# Access restrictions

An administrator narrows what the model can do through a server with start-time settings. The
binary stays the ceiling: a setting only takes away; it never adds a tool. A setting that is not
given restricts nothing — with none of them, every tool, answer and listed schema is as without
this feature, and SAP's authorization decides what is allowed.

The checks are **formal**: they read the call's own arguments (the tool, its dispatching value,
the package, request and table it names). They do not analyse code or document text; a class
written to read what is denied, or to create objects elsewhere, is a matter for SAP's
authorization, which remains the boundary (see [SECURITY.md](../../SECURITY.md)).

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
- A blank string is absent. An empty YAML sequence is absent except for `allow-actions: []`,
  which gives an empty allowlist.
- **A malformed entry stops the start** (`[MCP] <words>`, exit `1`), as do denied tables and
  allowed tables configured together. An empty entry or a stray separator is malformed.
- Every binary accepts every setting: an entry that touches nothing in that binary changes
  nothing, so one configuration fits all sixteen — except `script-only-actions`, which the four
  [tiny binaries](#the-tiny-binaries) refuse at start in every form: a shared environment that sets
  `MCP_SCRIPT_ONLY_ACTIONS` for the other binaries stops a tiny start too, so leave it out of the
  environment a tiny binary inherits. The http servers take them as start parameters of the
  process; every instance of a pooled server gets the same ones.

```yaml
restrictions:
  deny-actions:
    - Delete*
    - HandlerDelete
    - HandlerActivate.CLAS/OC
    - HandlerGetData.sql
  allowed-packages:
    - ZTEAM/**
    - $TMP
  allowed-requests:
    - A4HK9*
```

## Select tools and actions

An exact `allow-actions` entry wins over a matching `deny-actions` entry. A matching denial
otherwise closes the tool or action. The default governs every remaining action. With no
allowlist the default is `allow`. An allowlist changes it to `deny`, unless an explicit
`default-action` says otherwise.

```yaml
restrictions:
  allow-actions: [GetProgram, RunScript, GetScriptRun, StopScript]
```

This exposes the four named tools on a full binary that serves them. A `-ro` binary stays within
its read-only set. SAP authorization and the package, request and table checks still apply.
Use `allow-actions: [HandlerGet.PROGRAM]` on a compact binary to expose only program reads
through `HandlerGet`. A whole-tool grant includes all of the actions the binary serves for it.
The allowlist takes exact `Tool` or `Tool.value` entries, including exact supported ADT codes.

**An allowlist narrows a compact tool to the values it grants.** Under `--deny-actions=*
--allow-actions=HandlerGet.PROGRAM`, `HandlerGet` is listed with `object_type` `PROGRAM` alone; a
call naming another value is refused, nothing sent. `HandlerGetData.sql` alone leaves the SQL
mode, with `sql_query` required. A tool with two dispatching arguments needs a value of each:
`HandlerLock.lock` alone lists no `HandlerLock`; `HandlerLock.CLASS,HandlerLock.lock` lists it for
`CLASS` with both actions; `HandlerLock.CLASS,HandlerLock.unlock` lets an unlock of another type
through and refuses a new lock on it. A tool the allowlist leaves out does not come back through
another form: with the background-run tools not granted, a long read lists no `background`.

To keep the base catalog and exempt a tool from a prefix denial, set the default explicitly:

```yaml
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
  With `script-only-actions: [HandlerGet.CLASS]`, the model's `HandlerGet` lists no `CLASS`, and a
  script's `HandlerGet` takes it.
- Script-only opens only what it names. It does not re-open a route a deny closed: under
  `deny-actions: [HandlerGet]` and `script-only-actions: [HandlerGet]`, scripts get `HandlerGet`
  and not `HandlerGetPartial`; name `HandlerGetPartial` too to open it.
- A tool no script may call (the session, batch, envelope, debugger batch and background-run
  tools) is closed for everyone by a script-only entry: the model does not see it, and a script's
  call is refused as before. An exact allow of it opens it to the model alone. The start line
  counts these tools. An exact entry for such a tool does not stop the start, so one configuration
  fits every binary. The script-run tools are the exception: a script-only entry never hides them,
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
`RunScript` / `HandlerScriptRun` follows the script view like any other tool — see
[A script's own calls](#the-script-run-tools) below.

### The script-run tools

`RunScript`, `RunScripts`, `StopScript`, `GetScriptRun` and, in the compact binaries, `HandlerScriptRun`,
`HandlerScriptRuns`, `HandlerScriptStop` and `HandlerScriptGet` are the model's way to start, read and stop scripts.
Script-only never hides them: a script-only pattern skips them, so `script-only-actions: ['*']`
leaves the model these tools.

- **A script-only entry that names one exactly stops the start** (`RunScript`, `RunScript.x`):
  `[MCP] Invalid <form> entry "RunScript": the script-run tools start scripts; hide them with
  <deny form>`, where `<deny form>` is the deny list in the same form: `--deny-actions`,
  `MCP_DENY_ACTIONS` or `restrictions.deny-actions`. A name of an embedder's own gets "a deny
  entry".
- **Beside a script-only list, what closes them is narrower than for other tools:**
  - a deny pattern (`*`, `Prefix*`) and the implicit default an allowlist brings leave them open;
  - an exact deny entry (`deny-actions: [RunScript]`) closes them;
  - a stated `default-action: deny` closes them;
  - once closed, only an exact allow entry opens them again.
- With no script-only list, deny and the default reach them as for any tool.

**`RunScripts` (`HandlerScriptRuns`) takes `RunScript`'s verdict (`HandlerScriptRun`'s)**, whatever produced it
(deny, allow, script-only, a pattern), unless an entry names the plural and not its base. Under a model
ceiling no list reaches a ceiling tool, so there the plural is never closed by an entry of its own:

- an exact `deny: RunScripts`, or a deny pattern that matches only the plural (`RunScripts*`), closes it alone;
- an exact `allow: RunScripts` opens it while `RunScript` is closed (allow entries are exact names);
- patterns matching both (`Run*`, `*`) reach both alike.

So a configuration that closes `RunScript` closes `RunScripts` with no new entry. To keep single runs out and
allow the parallel call: `deny: RunScript` and `allow: RunScripts`. See [`RunScripts`](SCRIPT_RUNS.md#runscripts).

**A script's own calls.** From a script only `RunScript` / `HandlerScriptRun` in wait mode is callable
among these tools ([A script runs scripts](SCRIPT_RUNS.md#a-script-runs-scripts)); `RunScripts`,
`StopScript`, `GetScriptRun` and the compact forms of the three are refused to it. For the script
the tool follows the script view like any other (deny, allow, script-only patterns), and a model
ceiling does not limit it: under the tiny binaries `deny: RunScript` closes the script's nested
start and leaves the model's. The nesting depth (`--script-nesting-depth`, default 1) bounds how
deep scripts start scripts and is not an access list.

### Examples

In every example the server serves `GetClass`, `UpdateClass`, `GetProgram`, `GetTable` and the
script-run tools `RunScript`, `RunScripts`, `StopScript` and `GetScriptRun`. Each example lists the tools the
model sees and the tools a script reaches.

YAML:

```yaml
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
restrictions:
  script-only-actions: ['*']
  allow-actions: [GetProgram]
```

- Model sees: `GetProgram`, `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`
- Scripts reach: `GetClass`, `UpdateClass`, `GetProgram`, `GetTable`, `RunScript`

Script-only with deny. Script-only wins, so the model keeps the script-run tools and scripts get
the two tools (the deny pattern closes `RunScript` for scripts too):

```yaml
restrictions:
  deny-actions: ['*']
  script-only-actions: [GetClass, UpdateClass]
```

- Model sees: `RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`
- Scripts reach: `GetClass`, `UpdateClass`

An exact deny of a script-run tool still closes it; `RunScripts` follows `RunScript`, so `deny-actions: [RunScript]` hides both:

```yaml
restrictions:
  deny-actions: [RunScript]
  script-only-actions: [GetClass]
```

- Model sees: `UpdateClass`, `GetProgram`, `GetTable`, `StopScript`, `GetScriptRun`
- Scripts reach: `GetClass`, `UpdateClass`, `GetProgram`, `GetTable`

A stated `default-action: deny` closes everything not allowed, the script-run tools too, so they
are allowed by name:

```yaml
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
`ToolAccessOptions` or to `HandlerExporter`, or carried by a `ToolSet`) fixes the model's tools: the model
sees the ceiling's tools that the server serves, whatever allow, deny and script-only say, and no setting
widens or narrows it — **no list reaches a ceiling tool**, by name or by pattern, an exact `deny: RunScripts`
included (the exception that let an exact deny hide the plural under a ceiling is gone, for an embedder's own
ceiling too). A ceiling that names `RunScript` still keeps `RunScripts` (and `HandlerScriptRun` keeps
`HandlerScriptRuns`) as its base tool's companion. A tool the server does not serve is not added.
Allow, deny and script-only then decide what scripts may call. `SCRIPT_MODEL_CEILING`
is the eight script-run tools (`RunScript`, `RunScripts`, `StopScript`, `GetScriptRun`,
`HandlerScriptRun`, `HandlerScriptRuns`, `HandlerScriptStop`, `HandlerScriptGet`) plus
`ListResources`, `ReadResource`, `WriteResource`, `WriteScript` and `DiscardResource`;
`SCRIPT_MODEL_CEILING_HTTP` adds `SessionOpen` and `SessionClose`. The four [tiny binaries](#the-tiny-binaries)
carry them (a `ToolSet`'s `modelCeiling`, which `registryOf` and `restrictedStart` apply by default); no other
binary has a ceiling. No flag, variable or YAML key reads it.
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
| `Tool.value` | one value of a compact tool's dispatching argument: `object_type` (HandlerActivate, HandlerCheckRun, HandlerCreate, HandlerDelete, HandlerDeletionCheck, HandlerGet, HandlerGetPartial, HandlerLock (and its `action`: `HandlerLock.lock`, `HandlerLock.unlock`), HandlerUpdate, HandlerUpdatePartial, HandlerValidate), `target_type` (HandlerProfileRun), `action` (HandlerAbapGit, HandlerAbapGitGet, HandlerBatch, HandlerDebugBatch, HandlerSession, HandlerSystem), `operation` (HandlerDebugSession, HandlerDebugStep, HandlerDebugBreakpoints, HandlerDebugMaintain); and `HandlerGetData.sql`, the `sql_query` mode |
| `Tool.CODE` | on HandlerActivate and HandlerGet, an ADT type code as the ADT tables write it (`HandlerActivate.CLAS/OC`, `HandlerGet.DDLS/DF`) |
| `Tool.prefix*` | every value (and, on HandlerActivate and HandlerGet, every code) starting with `prefix` (`HandlerDebugSession.get*`; `HandlerActivate.CLAS*` names `CLASS` and `CLAS/OC`) |

- Names match exactly, case included. Malformed: `*` other than at the end, `*.value`,
  more than one `.`, an empty part, a tool part with anything but ASCII letters and digits, a
  value with anything but ASCII letters, digits, `_` and `/`.
- **Each entry denies exactly what it names.** A denied value is removed from the tool's
  schema and its description; every other value stays, even one that reaches the same ADT
  endpoint (`HandlerActivate.CLASS` leaves `BEHAVIOR_IMPLEMENTATION` and the code `CLAS/OC`).
  An administrator who wants a whole object kind out denies every value that names it.
- **A hidden value leaves the tool's search text too**
  ([TOOL_SEARCH.md](TOOL_SEARCH.md#texts-per-system-type)): on every compact tool narrowed by
  value, the keywords the search table groups under that value and its part of the semantic
  sentence leave the `_meta` the tool is listed with. `HandlerGetData.sql` takes the SQL words
  (`SQL`, `SELECT`, `query`) and "run an ABAP SQL SELECT" out of `HandlerGetData`'s;
  `HandlerAbapGit.push` takes `push`, `commit`, `export` and "push to the remote"; the same
  holds for the object types, `HandlerSystem`'s actions, and the batch, session, lock and
  debugger actions. A keyword several values share (`start debugging`, `breakpoint`) leaves
  only when all of them are hidden. A script-only value is left out of the model's texts the
  same way; a script's view is not listed and keeps it. Most values of a narrowed tool have
  words: a keyword, a part of the semantic sentence, or both (`HandlerAbapGitGet.modified_objects`
  has the keyword `modified objects` and "the modified objects"; `HandlerDebugMaintain`'s memory
  and data preview operations have their own phrases). `HandlerGetPartial` has no search text per
  object type, so narrowing its types changes none. A keyword that names no single value stays
  while any value of the tool is offered; a tool narrowed to one value keeps the words the values
  share, and its sentence keeps only that value's items beside the wording all values share
  (`HandlerDebugStep.setStackPosition` alone: "select a stack frame", no stepping;
  `HandlerDebugSession.deleteDebuggee` alone: "cancel an AMDP debuggee", no ending the session).
  Shared wording stays as written: `HandlerUpdatePartial` narrowed to `INTERFACE` still opens
  with "Change one method, form, module or a few lines of".
- **An ADT code is a value of its own.** Denying a name leaves its code; `HandlerActivate.CLAS/OC`
  closes the code. While any code of the tool is denied, its code arguments (`objects[].type`
  and `object_adt_type` on HandlerActivate, `object_adt_type` on HandlerGet) take codes as
  written in upper case only; without a denied code they take every spelling as before.
- A compact tool stays while any value of any form is left: HandlerActivate is removed only
  when every name and every code is denied; HandlerGet and HandlerGetData only by their tool
  entry. A tool with every name denied but codes left (HandlerActivate, HandlerGet's address
  parts) loses `object_type`; a variant with nothing left drops out of the tool's
  `available_in`.
- **HandlerGetPartial is narrowed by object type.** `HandlerGetPartial.CLASS`
  removes class outlines and class source parts from the tool. Existing
  `HandlerGet` denials carry over: `HandlerGet` removes the new tool and
  `HandlerGet.CLASS` or `HandlerGet.CLAS/OC` removes its class reads.
- **HandlerUpdatePartial is narrowed by object type, and `HandlerUpdate` denials carry over.**
  `HandlerUpdatePartial.CLASS` removes the partial write of classes. `HandlerUpdate` removes
  HandlerUpdatePartial too, and `HandlerUpdate.<TYPE>` its `<TYPE>`: each object is written there
  under its own type (a program include as `INCLUDE`, a function module as `FUNCTION_MODULE`,
  a function group's includes as `FUNCTION_GROUP`). A class's local includes and the classes
  written as class includes have no type of their own there, so a denial of `HandlerUpdate.LOCAL_TYPES`,
  `.LOCAL_DEFINITIONS`, `.LOCAL_MACROS`, `.LOCAL_TEST_CLASS`, `.BEHAVIOR_IMPLEMENTATION`,
  `.UNIT_TEST` or `.CDS_UNIT_TEST` removes HandlerUpdatePartial's `CLASS`.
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
- **`HandlerLock.FUNCTION_INCLUDE` is new in 26.1.0.** No `HandlerLock.<TYPE>` denial written
  before it closes it: a list that denies lock types one by one adds `HandlerLock.FUNCTION_INCLUDE`.
- **Acquiring a lock requires permission to release it on the same type.** Denying
  `HandlerLock.unlock` also removes `lock` wherever no exact grant restores the unlock.
  A policy that allows only `HandlerLock.lock` exposes no lock actions. Denying `HandlerLock.lock`
  alone leaves `action: unlock` available to release a held lock. `HandlerLock.<TYPE>`
  applies to both actions on that type.
- **The 23.x `HandlerUnlock` entries never fail open.** `HandlerUnlock` and a prefix naming it
  (`HandlerUn*`) deny HandlerLock's action unlock and therefore remove unpaired locks.
  A value entry such as `HandlerUnlock.CLASS` stops the start and points to `HandlerLock.unlock`
  and `HandlerLock.<TYPE>`.
- **Denying `Activate*` closes only the activation tools**, not the `activate` argument of a
  write (`UpdateClass` with `activate: true`).
- An entry that matches nothing in this binary is ignored and named in the start line.
- **HandlerSystem is narrowed by `action`** (`HandlerSystem.where_used`, `HandlerSystem.atc_*`):
  a denied action leaves the `action` enum, the description, and every argument only denied
  actions take; an argument another action left takes too stays, in that action's words.
  `where_used` takes no deniable object type: the 23.x entries `HandlerWhereUsed.<TYPE>` match
  nothing and are named in the start line, and nothing replaces them.
- A batch can record only registered tools and values: a denied one cannot be recorded.
- A script can call only registered tools and values: a denied one is refused to it as to the
  model ([Script runs](#script-runs)).
- **The prompts follow the tool policy.** Compact prompts that acquire a lock require both
  `lock` and `unlock` for that target. A prompt lists the `object_type` values whose tools are
  registered: `CreateClass` or `HandlerCreate.CLASS` removes `class` from `create`;
  `HandlerLock.CLASS` removes `class` (and every class include) from compact `update`;
  `HandlerSystem.where_used` removes compact `where_used`; `HandlerSystem.transports` removes
  `list` from compact `transport`. A prompt with no value left is not listed, and `Create*` or
  `HandlerCreate` removes the `create` prompt. No prompt reads a deny entry itself; a value
  outside the served set is refused by `prompts/get`
  ([PROMPTS.md](PROMPTS.md)).

## Allowed packages, allowed requests

Checked once per call, at the handler's start, before the call's own requests are sent (a subtree
entry first reads the package tree, below). Only the tools a `-ro` binary does not serve are checked:
no read is, `CheckPackage` and `ValidateServiceBinding` among them, whatever package they name. A
write call that names a package (`package_name`; with
`object_type` `PACKAGE`, the `object_name` of a lock or an unlock; on a package create, the parent
`super_package`; the `target.name` of a unit run whose `target.kind` is `package`: `RunAbapUnit`,
compact `HandlerUnitTestRun`; the `name` of each `objects[]` entry an activation reads as a package,
and compact `HandlerActivate`'s `object_name` with `object_type` `PACKAGE` or an `object_adt_type`
read so; the `object_name` of each transport entry of type `DEVC`) or a request (`transport_request`,
`transport_number`, `target_number`) in its arguments runs only when each name matches its own
list. A call that names several is refused whole when one is outside.

- A package is checked by its own name on its lock, unlock, update and delete. A
  `super_package` is checked only on a package create, where it is sent; a lock or a check
  accepts it and sends nothing of it.
- **A package create's `super_package` must be readable.** SAP creates the package with no super
  package when the named one cannot be loaded, so while an allowed-packages list is configured
  the server reads the given parent before the create, and a parent that cannot be read refuses
  the call `package_tree_unreadable`. Without a list nothing is read.

- Only the tools a binary's `-ro` twin does not serve are checked: **reads are not checked**
  (`GetPackage`, `GetTransport`, `HandlerGet`).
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
  `HandlerActivate`): an entry is a package when the activation reads its type as `DEVC/K` — the
  code in either case, the main type `DEVC`, or the name `package`; any other entry is not checked.
- **A transport entry of type `DEVC`** (`MoveTransportObjects` and compact
  `HandlerTransportMoveObjects` for each `objects[]` entry, `AddTransportObject` and
  `RemoveTransportObject` for the one object): the type in any case, whatever the program id
  (`pgmid`). Any other entry is not checked. A remove takes the entry matching the given type,
  name and position together, so the entry removed is the one whose name was checked.
- A subtree entry makes the server read the package tree: a package below an allowed subtree is
  found by reading each super package up to the subtree's root. For a package create the new
  package's parent is the call's `super_package`; a top-level package has none, so its create
  runs when an exact or prefix entry names it. A tree that cannot be read (SAP does not
  answer a package, or a package is met twice) refuses the call.

## Denied tables, allowed tables

Apply to the data tools (`GetTableContents`, `GetSqlQuery`, compact `HandlerGetData`'s table
read and `sql_query`), served only with `--enable-data-tools`. Either a list of tables whose data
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
| `GetAbapGitBranchInfo` (`branch_info`, cloud) | `package_name` against the allowed packages | the argument: the package SAP links into to answer (`CL_ABAPGIT_RES_REPO_BRANCH_EXT->post` L120, the link removed at L184) |
| `PushAbapGitRepo` (`push`), `UnlinkAbapGitRepo` (`unlink`), `SwitchAbapGitBranch` (`switch_branch`, on premise) | the repository's package against the allowed packages | the repository list's entry for `repository_key` |
| the reads (`ListAbapGitRepos`, `CheckAbapGitExternalRepo`, `GetAbapGitModifiedObjects`, `GetAbapGitStaging`, `CheckAbapGitRepo`, `GetAbapGitFile`, `GetAbapGitErrorLog`; `HandlerAbapGitGet`) | not checked, as every read | — |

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
| a key the list does not show with a package and a URL, or a list that cannot be read | `abapgit_repository_unknown` |
| an `app_log_key` that is not the run log the list shows for that repository | `abapgit_run_log_not_paired` |
| an entry showing more than one run log | `abapgit_run_log_ambiguous` |
| the run log asked of an on-premise system (its list carries no run log) | `abapgit_run_log_not_served` |
| a pull's `overwrite` naming one object twice | `abapgit_overwrite_duplicate` |
| a pull's `overwrite` on premise, whose pull takes no selection | `abapgit_overwrite_not_declared` |
| a pull's `overwrite` naming an object the modified-objects list does not hold (the repository list and the modified-objects list read, no pull) | `abapgit_overwrite_not_listed` |
| a pull's `overwrite` naming a name the modified-objects list holds under two types, in one of its two lists or across both: SAP selects by name within each list (the repository list and the modified-objects list read, no pull) | `abapgit_overwrite_ambiguous` |
| a `url` that is no URL written as the URL parser writes it, or carries a user, a password, a query, a fragment or a dot segment | `abapgit_url_refused` |
| `x-abapgit-*` headers that state no approved endpoint | `abapgit_endpoint_refused` |
| a system whose discovery does not list abapGit, or cannot be read | `abapgit_not_served` |
| `background` on a call that does not take it (cloud, or another action) | `abapgit_background_not_declared` |

### Denied actions

Each full tool is denied by its name (`PushAbapGitRepo`). The compact tools are narrowed by `action`: `HandlerAbapGitGet.repos`,
`.external_repo`, `.modified_objects`, `.staging`, `.checks`, `.file`, `.error_log`;
`HandlerAbapGit.link`, `.unlink`, `.pull`, `.push`, `.switch_branch`, `.branch_info`. A denied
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
[MCP] Access restrictions: deny-actions 4 (matching nothing here: DebugStep), allowed-packages 3 (package tree read), allowed-requests 2
[MCP] Access restrictions: script-only-actions 3 (matching nothing here: GetFoo; closed for everyone: 2)
```

It names list counts, any explicit default action, the package-tree read when a subtree entry
is configured, and the deny entries that match nothing in this binary. The script-only clause
counts its entries, names those that match nothing and counts the tools it closed for everyone
(the tools no script may call); each part appears only when there is something to say. A model
ceiling (an embedder's, or a tiny binary's), adds `model ceiling <n>`: the number of tools the
model sees, the ceiling's tools this binary serves (9 for a stdio tiny binary, 11 on Streamable
HTTP), not the size of the ceiling's name list.

## Script runs

A script ([Script runs](SCRIPT_RUNS.md), new in 26.2.0) reaches nothing the model could not,
except what [script-only actions](#script-only-actions) open to it — or, under a model ceiling
([the tiny binaries](#the-tiny-binaries)), the set's script-eligible tools the model cannot call;
there a script-only list is refused. Its
calls go through **the same admission** as a model's call — one function on both paths: the
session's effective tool set (with the tool policy already applied), the
raw abapGit refusals, the schema, the allowed packages, requests and tables, the abapGit
admission — and a refusal reaches the script as the same answer the model would get. The script
side only adds refusals: the session-bound, batch, envelope, debugger batch, background-run and
script tools (but for `RunScript` / `HandlerScriptRun` in wait mode,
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
`StopScript`, and in the compact binaries `HandlerScriptRun`, `HandlerScriptGet`,
`HandlerScriptStop`. On a server without a model ceiling, denying `RunScript` (`HandlerScriptRun`)
keeps scripts out of that server; the other two then have nothing to read or stop. On the
[tiny binaries](#the-tiny-binaries) the script tools are fixed: no list removes them, so a deny does
not keep scripts out — to run without scripts, use a binary that is not tiny. The names are new in 26.2.0, so no deny list
written before names them, except through a prefix (`Run*` denies `RunScript`, `Get*`
`GetScriptRun`). Beside a script-only list a deny pattern (`Run*`, `Get*`, `*`) leaves the
script-run tools open: only an exact deny entry or a stated `default-action: deny` closes them
([The script-run tools](#the-script-run-tools)). A list that denies the write tools one by one does not deny a script calling the
ones it leaves; it needs no new entry for that, since a script reaches only what the list left.
A list meant to keep programs the model writes off the server adds `RunScript`
(`HandlerScriptRun`).

The same action lists apply to `WriteResource`, `WriteScript` (26.5.8), `ReadResource`, `ListResources` and
`DiscardResource` on servers with a [script resource store](SCRIPT_RUNS.md#resources-for-scripts)
(the last two new in 26.5.1, so a list written before names them only through a prefix:
`List*`, `Discard*`; a deny list reaches `WriteScript` by its name or a prefix such as `Write*`,
an allow list — exact names only — by its name). All five are `read-only` in the policy: they change no SAP object and open
no SAP connection. The lists apply alike to an MCP call, to `mcp.call` inside a script and to a
call stating `background: true`: the three reach the same verdict, except for script-only
actions, which a script reaches and the model does not. A `RunScript` **the model calls** takes
`script_uri` while either view keeps `ReadResource`, the model's or a script's: a deny of
`ReadResource` prevents the model from starting a script by `script_uri` only when no script-only
entry and no model ceiling keeps `ReadResource` in one of them. A `RunScript` **a script calls**
(a nested start) takes `script_uri` only while the script view keeps `ReadResource`: on a tiny
binary with `ReadResource` denied the model still starts a saved script, and that script's own
`RunScript` with `script_uri` answers `resource_not_available`. Writing or discarding a resource
affects the MCP host's store only.

## The tiny binaries

`mcp-abap-adt-tiny`, `-tiny-ro` (stdio) and `-tiny-http`, `-tiny-http-ro` (Streamable HTTP) serve the core or
core-ro tools to **scripts**, and to the model only a fixed list: the script runs and the resources
(`DiscardResource`, `GetScriptRun`, `ListResources`, `ReadResource`, `RunScript`, `RunScripts`, `StopScript`,
`WriteResource`, `WriteScript`; over Streamable HTTP also `SessionOpen` and `SessionClose`). That list is the
set's model ceiling ([above](#in-code-an-embedder-or-a-hub)), so allow and deny mean something else here:

- **They decide what scripts may call**, with the usual syntax and precedence. With nothing set, every
  script-eligible tool of the core (or core-ro) set is open to scripts; a deny entry closes a tool for scripts;
  an exact allow opens one even under a deny pattern (`deny-actions: ['*']` with `allow-actions: [GetClass]`:
  scripts reach `GetClass` and nothing else).
- **They never add a tool to the model's list or take one from it.** `deny-actions: [RunScripts]`,
  `RunScript*` or `*` leave the model's list as it is; a tool outside the list (`GetClass`) is not callable
  by the model whatever the lists say.
- **`--script-only-actions` stops the start** (`MCP_SCRIPT_ONLY_ACTIONS`, `restrictions.script-only-actions`,
  an empty YAML list included): the model sees only the ceiling, so hiding tools from it has no meaning. The
  start ends with `[MCP] …` and exit `1`; the tiny binaries' help and config template do not offer the option.
  The variable counts even when the environment is shared with other binaries: a `MCP_SCRIPT_ONLY_ACTIONS`
  set there for core stops a tiny start.
- Scripts on `-tiny-ro` and `-tiny-http-ro` cannot write to SAP: they reach the core-ro tools.

```yaml
restrictions:
  deny-actions:
    - Delete*
  allow-actions:
    - DeleteClass
```

Model sees (`mcp-abap-adt-tiny`, stdio): the nine tools above, exactly. Scripts reach: every script-eligible core
tool except the `Delete*` tools other than `DeleteClass`. See
[Script runs](SCRIPT_RUNS.md#the-tiny-binaries).

## Tool profiles

A tool profile serves only the tools one use case needs: `tools/list` carries a fraction of the set (core
`analytics/explain-report`: 75 of 310 tools; compact: 21 of 54, measured on stdio,
2026-12-16). One profile at a time: chosen at start, and switched by the model at run time within what the
restrictions allow ([Switching the profile at run time](#switching-the-profile-at-run-time-useprofile)):

| Setting | CLI | Environment | YAML (`--conf`) |
|---|---|---|---|
| The profile served | `--profile` | `MCP_PROFILE` | `profile` |
| The config file's own profiles | — | — | `profiles` |

**It decides the model's list alone** (owner, 2026-12-16), at a start with `--profile` and after `UseProfile` alike.
A script's view is the launch's bound — `restrictions` and the binary's set (a `-ro` binary's read-only set; tiny's
scripts the whole core set behind the model ceiling) —, never the profile: under `--profile support/script-generation`
the model holds no ABAP tool and its scripts reach every SAP tool the server allows.

**It only narrows.** The model's list is (set ∩ profile) under the ordinary restrictions: a tool, a value or a row is
the model's where the binary's set, the profile and `restrictions` all serve it. A tool `deny-actions` names stays denied, an
`allow-actions` list beside a profile serves what both allow (never the union), and the package, request and table
lists still apply. The model ceiling of a tiny binary still holds, and stays whole: every profile keeps the session and
store tools (below).

A profile is a name and two lists in the grammar of their `restrictions` lists — `allow-actions` (exact tools and
`Tool.value` actions) and `deny-actions`; nothing named is denied. A `script-only-actions` key in a profile is refused:
what scripts reach is `restrictions`' (`restrictions.script-only-actions`), never a profile's.

```yaml
profiles:
  my-reads:
    allow-actions: [GetProgram, GetInclude, ReadResource]
profile: my-reads
```

**The shipped profiles** — one per use-case and workaround guide page, named `<group>/<page>`, on every set — are
derived from the page at start, never hand-listed:

- the tools the page itself names on the set: its tool links and the tools of each tool hint it links
  (`program-include`, `ddic`, …). A development, support or workaround page takes each hint's group whole, write
  tools included (the debugger's breakpoints and listener, a trace's schedule); an analytics page only its reads —
  the tools whose description opens with `[read-only]` (owner, 2026-12-16), so `analytics/explain-report` serves
  `GetProgram` and `GetFunctionModule`, never `CreateProgram` or `DeleteTable`. On compact the tool with the link's value as a `Tool.value` grant (`HandlerGet.PROGRAM`, never all of
  `HandlerGet`), the whole tool only where the link carries no value. A profile carries its primary use case alone: a workaround or use case the page links to is not
  followed (`development/run-class-or-fm` does not carry the `workaround/helper-class` tools);
- the guide tools `FindGuide`, `ReadGuide`, `FindTool` and the resource tools `ListResources`, `ReadResource`;
- the set's own tools no use case names, where the set serves them: the long session (`SessionOpen`,
  `SessionClose`; compact `HandlerSession`) and the resource and script store (`WriteResource`, `WriteScript`,
  `DiscardResource`), so a Streamable HTTP session and a tiny model ceiling work under a profile;
- where the page has a scripts route on the set (a library script or the scripts guide among its links, or a scripts
  prompt of it): `RunScript`, `GetScriptRun`, `StopScript` (compact `HandlerScriptRun`, `HandlerScriptGet`,
  `HandlerScriptStop`); what its library scripts call is theirs through the launch's script view;
- on tiny, whose model calls no ABAP tool: the script-run tools; the page's tools are its scripts', through the
  launch's script view.

A page whose own tools and own scripts' calls (`@calls`, through each script they run, `@runs`) the set serves none
of has no profile on that set. A page whose route is its library script alone (`workaround/class-enhancement`,
`workaround/texts`) gets the guide, session, store and run tools: no ABAP tool for the model itself, its script's
calls the launch's. `support/script-generation` names only the script, resource and guide tools: its profile is the
guide, session, store and run tools, so under it the model holds no ABAP tool and its scripts reach every SAP tool the
server allows.

| Profile | Page | core | compact | tiny |
|---|---|---|---|---|
| `analytics/explain-report` | Explain what a program does | yes | yes | yes |
| `analytics/change-impact` | The impact of a change | yes | yes | yes |
| `analytics/find-usages` | Where an object is used | yes | yes | yes |
| `analytics/document-development` | Document a development | yes | yes | yes |
| `development/change-activate` | Change an object and activate it | yes | yes | yes |
| `development/create-rap` | Create a RAP business object and its service | yes | yes | yes |
| `development/run-class-or-fm` | Run a class, a report or a function module | yes | yes | yes |
| `support/debug` | Debug running code | yes | yes | yes |
| `support/dump-analysis` | Find why a short dump happened | yes | yes | yes |
| `support/trace-profile` | Find where a run spends its time | yes | yes | yes |
| `support/script-generation` | Write a script of your own | yes | yes | yes |
| `workaround/helper-class` | Run code no tool runs: a helper class | yes | yes | yes |
| `workaround/run-sequence` | Run several function modules, reports or classes in order | yes | yes | yes |
| `workaround/customizing` | Customizing that only standard logic answers | yes | yes | yes |
| `workaround/logs` | Read application logs and job logs | yes | yes | yes |
| `workaround/texts` | Read documentation, message long texts and SAPscript texts | yes | yes | yes |
| `workaround/field-catalog` | A table's field catalog: offsets, labels, fixed values | yes | yes | yes |
| `workaround/transport-keys` | The table keys a transport request carries | yes | yes | yes |
| `workaround/version-history` | Read the version history ADT does not serve | yes | yes | yes |
| `workaround/class-enhancement` | Read a class enhancement | yes | yes | yes |

**Under a profile** the guides' prompt catalog lists only the profile page's prompts (its tools and scripts prompts, as
the set serves them; none for a config-file profile); the operation prompts still follow `--tool-prompts`. The
server's instructions start from the profile's page.

**Refused at start** (`[MCP] Tool profile "<name>": <reason>; the server did not start`, exit `1`), with no fallback:
an unknown name; a profile that leaves the binary's set no tool; a config-file profile named like a shipped one. A
malformed entry of a config-file profile is refused like any config-file value, naming its key
(`profiles.<name>.allow-actions (config file)`).

**Embedders**: `HandlerExporter`'s `profile` option (`ToolProfile`, built with `toolProfileOf(name, { allow, deny,
scriptOnly }, form)` from `@mcp-abap-adt/lib/handlers`) applies one the same way; the guides export
`shippedProfiles(view, library)`, `profilePromptNames(name)` and `profilePageUri(name)`.

### Switching the profile at run time (`UseProfile`)

New in 26.6.0 (owner-approved design 2026-12-16). Every binary — core, compact, tiny, their read-only and Streamable
HTTP twins — serves the tool `UseProfile { name }` beside the session and store tools, and the prompt
[`choose-profile`](PROMPTS.md#choose-profile) beside it, wherever the restrictions allow a profile at all. Its
description tells the model to switch to the profile the user named and, when the user has yet to name one, to agree
one with the user first (the `choose-profile` prompt, where served).

- **`--profile` is only the start; the restrictions are the bound** (owner, 2026-12-16). The bound is what the set
  serves the model under `restrictions` alone — the set's own ceiling kept (tiny's model ceiling, a `-ro` binary's
  read-only set), never the start's `--profile`. A profile is offered (in `UseProfile`'s `name` enum, and in
  `choose-profile`) where the restrictions leave it a tool, with or without a start profile: started small
  (`--profile workaround/class-enhancement`), the model switches up to `analytics/explain-report`. A denied tool stays
  closed whatever the profile, and each profile's tools carry the narrowing a start with it gives them.
- **What a switch serves** is what a start with `--profile <name>` serves the model: the profile's tools with their
  narrowed schemas, the tools the server adds beside them, the guide tools (`FindTool`, `FindGuide`, `ReadGuide`) built
  from the view now, and the profile page's prompts (`choose-profile` stays). The `instructions` are sent once, at
  `initialize`, and stay as they were.
- **Scripts keep the launch's view.** A script reaches every tool the launch's bound gives it — `restrictions` and the
  binary's set, never a profile, the start's `--profile` included — and never `UseProfile`: a tool a profile hides
  from the model is still called from a script (`FindTool` shows its call).
- **One notification per switch:** `notifications/tools/list_changed` once where the tool list changed, and
  `notifications/prompts/list_changed` once where the prompts did; nothing for a switch to the profile served now.
- **The answer** — `{ profile, tools, if_not_offered }` — lists the tools served now and says what to do where the
  client did not reload its tool list: call them inside a script with `mcp.call` (named only where the model is served
  the run tool, `RunScript` / compact `HandlerScriptRun`), or start the server with `--profile <name>`; and that
  `FindTool` follows the switch. On the 2026-07-28 era a client with a `subscriptions/listen` stream open gets the
  change on it, and the answer waits — no timer — until the client re-reads `tools/list` or sends any other request,
  whichever comes first, so its next model request carries the new tools; without a listen it answers at once.
- **Where the switch lives.** stdio: the server instance (one instance, one MCP session). Streamable HTTP: the long
  session, by its `state_handle` — `UseProfile` declares the argument; outside a long session it answers that a switch
  needs one, and a handle that names no open long session of the instance it reached (unknown, ended, another
  session's) is answered `state is not available`, alike. Another long session, and a request without a handle, keep
  the start's tools. On HTTP a client sees the switched list only on requests that carry the long session's handle
  (`x-mcp-state-handle` on `tools/list` and on its `subscriptions/listen`); one that sends no header keeps listing the
  start's tools — and no client measured sends it (2026-12-16: Claude Code and Codex keep their list and refuse the
  added tools themselves; agy reaches them through its generic `call_mcp_tool` with the `state_handle`). So on HTTP
  the tool's description says that the client's own list stays as it was, and its answer and `choose-profile`
  (computed at the switch) say that the switched tools are reached by calls carrying the long session's `state_handle` (a script's `mcp.call` where the
  model has the run tool, or a client that calls tools by name), and otherwise `--profile <name>` at the start.
  ([Which clients follow a switch](CLIENT_CONFIGURATION.md#which-clients-follow-a-profile-switch).)

Which clients reload their tools after a switch: [Client configuration](CLIENT_CONFIGURATION.md#which-clients-follow-a-profile-switch).

**Embedders**: `BaseMcpServer`'s `profileSwitch` option (`ToolProfileSwitch`, built with `profileSwitchOf` from
`@mcp-abap-adt/lib/tool-set`) serves it; `useProfile(name)` switches
programmatically, and `onListChanged(listener)` tells a host of each list a switch changed.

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
- a use case or workaround leaves out a step whose tool, tool hint or workaround is not served, and
  links only to what is; one whose requirements are not served is neither listed nor read;
- a guide with nothing left — every tool of its group denied, or every value an entry is restricted
  to — is neither listed by `ListResources` nor read by `ReadResource`.

The guides add no check of their own. A pair the schema still offers but the lists deny (a value
the schema cannot drop) is refused at the call, as for any caller.

## Script library

The script library (`mcp-abap://library/…`, [its README](../../script-library/README.md)) follows the
same decision, by tool and by the values a script names. A library script declares in its header
(`@calls`) the tools it calls and, for a compact tool it calls with one dispatch value, that value
(`@calls HandlerCreate CLASS`):

- it is shown in its group's catalog only where every one of those tools is among the tools scripts
  may call on this server, every value it names is offered by the tool's schema (a denied value is
  cut from it, so `HandlerCreate.CLASS` denied hides the compact workaround scripts), and where it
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

## GetObjectDraft and HandlerGet `part: 'draft'`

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
`HandlerGet`'s `object_type`, so `part: 'draft'` serves the same types.

**Not offered:** a package and a message class (their ETags do not follow the version), and a
service binding (its change is a publication, not an unactivated write).

In batch mode both are recorded: their reads go into the batch envelope.

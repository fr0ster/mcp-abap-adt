# Guides and the script library

A task can start with you asking the agent to write a script for the work. Review the code and
its result, then decide whether to keep the script. The agent can save the scripts you choose,
reuse them for later tasks, and improve them as the work changes. You can review the changes
and ask the agent to run the script again. The scripts you keep carry what worked into the next task.

A server can serve read-only resources beside the ones a session writes: guides on what to call and
how (`mcp-abap://guide/…`) and a library of ready scripts (`mcp-abap://library/…`). Each comes from a
*resource provider* registered on the server (lib's `resourceProviders`). The model reads them the
way it reads any resource, and runs a library script by its URI, so the script's code never has to
enter its context.

## How the model finds things

The model has three ways in, and needs no tool list to use them.

- **The server's instructions**, sent once at initialize. The first line says where resources are:
  `ListResources` lists them, its `query` keeps those whose URI or description holds every word,
  `ReadResource` reads one, and the run tool (`RunScript`; `HandlerScript` `run` on the compact
  binaries) runs a script by its URI (`script_uri`), and a run's answer names the SAP system it
  reached (`system`, its id). The second line says that independent calls go together — tool
  calls in one turn, scripts in one `RunScripts` call (`HandlerScript` `run` on compact) where served,
  reads inside a script with `Promise.all` — up to the limits the descriptions state, and that a
  call that takes another's data waits for it; where the model is served no run tool, it names
  tool calls alone. Each provider adds its own lines after them, for
  example where the guides' index is; the library's line says that `FindScript` (compact: `HandlerScript` `find`) finds its ready scripts
  and their interfaces. The instructions are fixed when the server
  starts: they name no tool the access configuration might deny. What a server actually offers is
  in the guides.
- **`FindScript`** (compact: `HandlerScript` `find`, `max_results` for `limit`). It finds the scripts this server serves, then the user's own — saved, or files of `MCP_SCRIPT_DIR` ([Finding a script](SCRIPT_RUNS.md#finding-a-script)) —, by
  the words of the task: those holding the most of them first, at most five unless `limit` says more
  (the answer says how many more matched), each with its URI, what it does in one sentence (its
  `@purpose`) and its args, generated from the typed headers (see the script library below). A
  script's name or URI alone answers that script whole (every one of that name, the user's own too; [none of them runs](SCRIPT_RUNS.md#scripts-of-one-name) until the user deletes or renames one): what it does and returns, how it works and
  each arg in words. The descriptions of the run tools (`RunScript`, `RunScripts`;
  `HandlerScript` `run` on the compact binaries) name it and hold no list: a client
  may cut a long description, and the scripts after the cut stay unknown to the model.
- **`ListResources` with a `query`.** The listing holds the session's resources, then every
  provider's entries (`scope` `provider`). Words in `query` narrow it, case-insensitively, against
  each entry's URI and description: `ListResources({ query: "guide" })`.
- **Native MCP resources.** A client that shows resources itself reads them with the protocol's own
  `resources/list` and `resources/read`, which answer what `ListResources` and `ReadResource`
  answer. See below.

A provider's resources are never written or discarded: `DiscardResource` of one answers
`resource_not_available`, and a write always gets a URI of the store's own.

## The guides

The guides come from `@mcp-abap-adt/guides` ([its README](../../guides/README.md)). They are grouped
in layers, and no layer repeats another. The work itself — explain a development, write code, analyze a dump — is no
guide: each is a [prompt](#the-prompt-catalog) you pick, and the tools it needs are its profile's. You can add guides
of your own: [Your own profiles, prompts and guides](OWN_PROFILES_PROMPTS_GUIDES.md#a-guide).

| URI | What it holds |
|---|---|
| `mcp-abap://guide/index` | Every layer's served guides, one line each, under its layer, and the script library's catalogs. |
| `mcp-abap://guide/scripts` | How to work here: scripts first, one per step, data through resources. |
| `mcp-abap://guide/reading-much` | Reading much code or many objects: which way fits — outline and parts, where-used lines, an envelope or batch, a script — and what costs without use. The prompts whose task reads that much name it. |
| `mcp-abap://guide/tool-search` | Each allowed tool's search keywords and semantic text. |
| `mcp-abap://guide/clients/<name>` | Client hints for `codex`, `claude-code` and `antigravity`. Every client can read each page. See [Client hints](CLIENT_CONFIGURATION.md#client-hints). |
| `mcp-abap://guide/tools/<group>` | A tool hint, one per object class, the same groups on every binary: `class-interface`, `program-include`, `function`, `cds`, `ddic`, `rap`, `package`, `transport`, `search`, `debugger`, `runtime-trace`, `scripts-resources`. |
| `mcp-abap://guide/workaround/<name>` | A workaround for what no tool does but a script can: `helper-class`, `run-sequence`, `customizing`, `logs`, `texts`, `field-catalog`, `transport-keys`, `version-history`, `class-enhancement`. |

- **A tool hint** is a short handwritten text on the method for that object class — how it is
  built, that its structure is known before it is read, that what must be understood is read whole
  and a single unit where the question is about that unit, what to activate together, the usual
  pitfalls; it gives no order of calls — followed
  by the tools this server allows for it, computed when the hint is read. On core a tool
  with something to add comes with its advice line (what it answers and how large, its pitfalls),
  and a tool with nothing to add is named alone in the closing "Also in this group" line; a tool
  only a script reaches (under the profile `tiny`, every SAP tool) is shown with its call: `mcp.call('GetClass', { class_name })`. On compact a group lists the
  `Handler*` tools with that group's values of their dispatch field — `HandlerRead` in
  `program-include` with `PROGRAM`, `INCLUDE` and `PROGRAM_TEXT_ELEMENTS` —, their other dispatch
  fields whole (`HandlerWrite` `lock`'s `lock` and `unlock`), and an example of the arguments: the least
  arguments of one route, from a table of examples checked against each tool's handler and schema,
  the first whose route the registered schema still offers. A tool or route with none shows no
  example. `HandlerRead` also shows its reads of one unit by name and its lists of names
  (`- By name:`, its `read` and `list` values), each where the registered schema offers it.
- **A workaround** covers what ADT offers no tool for: a helper class that calls standard function
  modules — code no tool runs (a function module, a report with selection values), a sequence of
  runs that must share state, customizing values standard logic computes, application log messages
  and background jobs (`logs`; the library scripts `workaround/read-application-logs.js` and
  `workaround/background-jobs.js`), documentation, message long texts and SAPscript texts (`texts`;
  `read-documentation.js`, `read-sapscript-texts.js`), what a field list does not state — offsets,
  labels, fixed values — (`field-catalog`; `read-field-catalog.js`), the table keys of a transport
  request (`transport-keys`; `read-transport-keys.js`), and the version history ADT does not serve (`version-history`: packages, views,
  message classes, text elements, enhancements other than a source code plugin, a data element's
  and a domain's versions with their content (on premise the version tools list them; SAP refuses
  the content) and the older versions of a class enhancement — on premise the version tools list a
  class enhancement's two includes and read their current code —, through
  `SVRS_GET_VERSION_DIRECTORY_46`, `SVRS_GET_REPS_FROM_OBJECT`, `SVRS_GET_VERSION_REPS_40`,
  `SVRS_GET_VERSION_DTED_40` and `SVRS_GET_VERSION_DOMD_40`;
  the library script `workaround/read-version-history.js` does it in one run), and a class
  enhancement's code (`class-enhancement`: its …E, …EIMP and …EMnnn includes, each read over ADT from
  its version history, or found in `TRDIR` and read with `READ REPORT`, by the enhancement or by the
  class it enhances; `workaround/read-class-enhancement.js`). The include read (`GetInclude`, compact `HandlerRead` `INCLUDE`) reads an include named by more than 30 characters — ADT refuses such a name before reading it, `500` `SADT_RESOURCE 028` — from its version history: the active source from the list's `00000` entry, the inactive one from `99999` (else `00000`), the answer marked `read_from`. Where the list holds no such entry, for the working area and the metadata, it answers `ADT_INCLUDE_NAME_TOO_LONG`: whether the include exists (`WB_VERSIONING 001`: absent), and for one that exists or is open the ways to its source — the version history tools of its family, `RPY_PROGRAM_READ` from a script, and this script. Its helper class needs the class tools: `--set rw` serves them to the model; under `--set ro` a library workaround script gets them only with `--allow-workaround`, for its own temporary class. Where a
  tool already covers the work — a table read (the data hints name the SQL read, customizing kept
  in plain tables included), short dumps, text elements, system messages, the SAP Gateway error
  log — there is no workaround; the tool hint names it. The data tools are off by default, though,
  so a workaround script that needs table rows (log, job and text headers, documentation lines,
  transport keys) reads them with the SQL read where it is served and else selects them inside its
  helper class. A workaround page names the script and what it reads and leaves that route to the
  script: it names neither the SQL read nor a table read, which a server without the data tools
  does not serve.
- **The `scripts` guide** is the script hint. It names the run tools of the binary (`RunScript`,
  `RunScripts`; compact `HandlerScript` `run`) and `WriteScript` only where the
  model has them, the session keys a script may use (`{ session: n }`, n from 0 to the bound minus
  one), sub-runs and the debugger's wait from a script only where a script may call them, and a run
  by URI (a library script, a sub-run's `script_uri`) only where the caller may start one; on
  compact it shows a `mcp.call('HandlerRead', { object_type, … })` example.

The guides follow the access configuration: a denied tool is neither listed nor described (the
fixed words of a guide name a tool only where the caller has it), a compact hint shows only the
values the tool's registered schema still offers (its `enum`, or its `const` where one is left), a
workaround leaves out whole a step whose tool, value, hint or workaround is not served
and links only to what is, a page whose purpose is not served is not listed, and a guide with
nothing left is neither listed nor read ([Access restrictions](ACCESS_RESTRICTIONS.md#guides)). The server's
instructions name the profile the server starts with and what it is for, then add the guides' lines: know an object's
structure before reading it; for an analysis, where the library is served, the analysis catalog first;
where the index is, with its layers; and that the `scripts`
guide names the way to work. The library adds the analysis chain where it holds its scripts:
`corpus.js` from the object as its `root`, then `call-graph.js` and `dependency-graph.js` on the
corpus index, then `excerpt.js` for the lines. Where the model is served no run tool (`RunScript`,
compact `HandlerScript` `run`: denied, outside an allow list or a profile, or no script runs at all), the
instructions name no run, no library catalog and no `scripts` guide, and the library adds no line
(owner, 2026-12-16: never a route or a tool for something switched off).

**Profiles.** The tasks come in seven profiles, `read-code`, `model`, `changes`, `quality`, `support`, `debug` and
`development`: start with `--profile read-code`, or let the model switch with `UseProfile`. A profile serves the tools its tasks call, plus the available
guide, resource and script-run tools. Tool hints grant
nothing. `read-code`, `model`, `changes` and `quality` grant only read-only SAP tools directly. Where a step of a task
needs a tool of another profile, its prompt names that profile with the tools and asks for the switch there and back. The launch's tool set and restrictions govern what a
script can call.
The full availability
table and custom profile settings are in [Tool profiles](ACCESS_RESTRICTIONS.md#tool-profiles).

## The guide tools: FindGuide, ReadGuide, FindTool, FindScript

Where guide providers are registered (every binary of ours), the server also serves four tools that
make the guidance visible in `tools/list`, on core and compact, under every profile (under `tiny` in the model's
ceiling, beside the resource tools). They are registered after every other tool, once the server's
view is built, so each schema lists only what this server serves; allow and deny apply as for any
tool.

On compact, `FindGuide`, `ReadGuide` and `FindTool` are the actions `find_guide`, `read_guide` and `find_tool` of one
tool, `HandlerHelp` (since 2026-12-25), with the same inputs and answers, except that `find_tool` takes `task` where
`FindTool` takes `action`; beside them it serves the profile switch as `use_profile` (the core `UseProfile`). An access
entry names them as `HandlerHelp.find_guide` and so on. `FindScript` is `HandlerScript`'s action `find` (since
2026-12-27), with `max_results` for `limit` and the same answer, served where `FindScript` was; its entry is
`HandlerScript.find`.

| Tool | Input | Answer |
|---|---|---|
| `FindGuide` | `query` (words from the task; also matched in the name and description of the user's own guides) | `{ matches: [{ uri, kind, group, title, description }] }` — the pages `ListResources` lists for the same `query`, with the same descriptions, then the user's own guides; `kind` is `tools`, `workaround`, `library`, `scripts` or `tool`, and `own` for a user's own |
| `ReadGuide` | `uri`: a served guide page, a library catalog or an own guide | `{ uri, kind, text }` — the text `ReadResource` reads |
| `FindTool` | `action`, `object` (each an enum of the values this server serves), `query` (words matched in a tool's name, keywords, purpose, advice or registered compact modes; where no tool has them all, in the words of the tasks the tools are called for); at least one | `{ scripts: [{ uri, does }], matches: [{ name, group, actions, objects, purpose, task, route, advice, hint_uri, call, schema_uri }] }` — `scripts`, only with a `query` a ready script's words hold: the scripts that do the whole work; `task`, where the words are of a task: its title and the values the tool is called with for it; `advice` the tool's advice line where its hint has one (what its description does not say: when another tool or a library script serves better) |
| `FindScript` | `query` (optional words of the task, each looked for where a word starts in a script's URI, description and purpose, and in the whole header of the user's own (`log` finds `logs`, not `catalog`); a script's name or URI alone answers that script whole), `limit` (optional, the most scripts answered; 5 where not given) | `{ run, scripts: [{ uri, group, does, args, here?, returns?, how?, arg_descriptions? }], groups?, more?, note? }` — the scripts holding at least one word, the most words first, then the most in the URI, ties in the library's order, the user's own scripts after the shipped ones (`group` is `own`; one with no typed header has no `args`, and its `does` is the description it was stored with); without `query` every script in the library's order, and `groups` each group with its number of scripts; `does` the script's `@purpose` (its whole description where it has none); `here` what a run of it does on this server, where it declares its routes; `returns`, `how` and `arg_descriptions` (each arg in words), with `does` the whole description, only where one script is asked by its name; `more` how many more matched than `limit`; `run` the call that runs one; `note` where none has all the words (or any), more matched, or some of the user's own could not be read, and how to read one whole |

For a match such as `FORM_BODY` or `enable_only_types`, `route` identifies the mode
of the tool that accepts it. The result gives that mode's hint where available.
Selectors reflect the active tool profile. A mode available only within scripts
is marked `script_only`.

FindTool's facets come from what exists: a verb per tool family (read, search, where-used, create,
update, delete, lock, activate, check, test, run, trace, debug, transport, …), the tool hint groups,
and on compact the values a tool's schema offers for its group; every served tool has at least one
action and one object. A query no tool's own words answer, such as `business rule`, finds the tools of the
tasks that speak of it.
Repository and version history actions appear in the tool hints for search, package, program and DDIC reads. See [Compact repository reads](COMPACT_REPOSITORY_READS.md).

Their output schemas are not listed: no `tools/list` carries one (26.6.0); with
`--structured-content` they send structured content all the same. The guidance (the instructions, the index, the scripts guide) points to the
guide tools where they are served. The four tools keep the
rules every tool's description keeps (one sentence of the function, at most 160 characters, opening
with the verb of its action) and carry search texts in `tools/tool-search.json`, as every tool does.

<a id="tool-schema-pages-on-tiny"></a>

### Tool schema pages

Where the model does not see a tool's schema — under the profile `tiny`, every tool only scripts call — the guides
serve `mcp-abap://guide/tool/<name>`, generated from the tool as registered: the advice line, its
call from a script, its arguments (type, required, values, description) and, where the tool has an
output schema, its result fields. The tool hints link each tool's page. A tool the model
sees has no such page, since its schema is in the model's list.

A call from a script is shown with arguments the tool takes as shown: a tool that takes one of two
forms (one object or a list, a script by URI or as text, a write naming at least one thing) has an
example of one form (`guides/src/scriptExamples.ts`), a compact tool its first example; any other
tool its required arguments. A unit test runs every shown call of both families, under `tiny` and `full`,
through the tool's registered schema and its own rules.

## The script library

The library comes from `@mcp-abap-adt/script-library` ([its README](../../script-library/README.md)):
ready scripts the model runs by their URI, `RunScript({ script_uri, args })` (`HandlerScript` `run` on
the compact binaries), so their code never enters its context.

| URI | What it holds |
|---|---|
| `mcp-abap://library/<group>` | The group's catalog, generated from the scripts' headers: its use text and, for each script this server lets the caller run, what it does in one sentence, when to use it, its args in brief, the kinds of data it stores, what a run does on this server (the **Here** line), an example run and where its header is read whole (`FindScript` by its name, or `ReadResource` of its code). Each catalog fits one tool answer: at most 32,000 bytes under every view. |
| `mcp-abap://library/<group>/<name>.js` | A script, in the server's family: core gets its core version, compact its compact one. Run it by this URI. It is listed with its interface on one line as its description. |

`ListResources({ query: "library" })` lists each catalog and then each script of its group, the
script described by its interface on one line, `name(args: types) → { answer's fields } — what it
does` — for example `excerpt(index: string, take: {…}[], format?: "json"|"lines") → { summary: {
excerpts_uri: string, excerpts: integer, lines: integer, routes, resources, next }, data: { excerpts } } — Excerpts a corpus's
stored code …; stores them in a session resource, returns its URI.` The answer's fields are the
members of the header's `@output`, a scalar one with its type, an array by its name, an object by its
own members, one level down: a chained script reads `summary.index_uri`, not a guessed `index`.
The model calls a script right from that line alone; it never needs the script's code. The line
comes from the script's typed header ([Script runs](SCRIPT_RUNS.md#a-scripts-typed-header)), and
`RunScript` checks a run's `args` against the header's input schema before it starts; a refusal
quotes that schema.

**The run tools list the library too.** The descriptions of `RunScript` and `RunScripts`
(`HandlerScript` `run` on the compact binaries) end with a library section,
generated from the headers of the scripts this server serves — the same set `ListResources` lists,
by group; nothing where the library is hidden or none of its scripts is shown. One entry per script:
its URI and its `@description`, then its args in full — each with its type (an object's members and
an array's items spelled out, an enum's values), `?` after an optional one, the mode it belongs to
(`(with root)`, read from an arg description that opens `With …:` or `Without …:`), and
`give a, or b` for the alternatives; then the fields its answer holds (`returns:`, from its
`@output`, as on the interface line). For example:

```
- mcp-abap://library/analysis/excerpt.js: Excerpts a corpus's stored code by unit, include, line range or text, from the stored resources alone; stores them in a session resource, returns its URI.
  args: index: string, take: { unit?: string, include?: string, from?: integer, to?: integer, pattern?: string }[], format?: "json"|"lines"
  returns: { summary: { excerpts_uri: string, excerpts: integer, lines: integer, routes, resources, next }, data: { excerpts } }
```

The tool list is what a model always has in its context; listed there, a script is called right
without a catalog or resource read. The section costs about 7,400 characters on each of the two
run tools with the shipped library (core and compact alike). The description rules hold the
hand-written purpose and notes; the section is the headers' own text, kept out of those rules and
checked against the headers instead.

A script is shown only where all of these hold ([Access restrictions](ACCESS_RESTRICTIONS.md#script-library),
the tags in [the library's README](../../script-library/README.md#the-header)):

- code runs on the system: not on `legacy` (owner, 2026-12-15 — on 7.40 nothing runs code through
  ADT but synchronous ABAP Unit, which no run path here uses), so a legacy server shows no library
  script and no prompt that launches one;
- every tool it calls is a tool scripts may call on this server, and every dispatch value its header
  names (`@calls HandlerWrite create CLASS`) is offered by that tool's schema — a value the access lists
  deny is not;
- a script marked `@kind onprem` (every workaround script: their function modules are checked on
  premise only) is shown only where the system type the server states (`SAP_SYSTEM_TYPE`, or an
  embedder's `systemType`) is `onprem` (`legacy` is an on-premise system, but no script is shown
  there, as above); on cloud, and where no system type is stated, it is hidden;
- a script that runs other library scripts (`@runs <group>/<name>`) is shown only where each of them
  is shown, a script may run a script by its URI, and the nesting depth reaches as far down as its
  runs go: at least 1 for a script that runs scripts, 2 for one that runs a composing script (one
  more where only a script can run it);
- it can be run by its URI, by the model or by a script.

Every script ends with the error of a tool that answers one.

**Which scripts run together** (owner, 2026-12-21). Everything that can run in parallel runs in
parallel: the server's instructions say so in one line ([How the model finds
things](#how-the-model-finds-things)) — scripts whose input data is at hand go in one `RunScripts`
call (`HandlerScript` `run` on compact), as many at once as its description states
([`RunScripts`](SCRIPT_RUNS.md#runscripts)). A script needs data of a kind, wherever it comes from:
a run of this session, a resource of an earlier run, a URI the user gives. An arg that takes
another script's result declares the kind it takes with `"dataKind"` in `@input`, and a script
declares each kind it stores with `@stores <kind>` ([the tags](../../script-library/README.md#the-header));
its catalog block names those (`- Stores: \`corpus-index\``). Kinds are short kebab-case names; one
may name a part of that data (`code-facts.enhancement_calls`) where an arg takes only that. Two kinds
today: `development` (`development_uri`), stored by `development`, `development-overview` and
`collect-facts`, taken by the `development` arg of `corpus`, `call-graph`, `dependency-graph`
and `where-used`; and `corpus-index` (`index_uri`), stored by `corpus`, `impact-analysis`,
`development-overview` and `collect-facts`, taken by the `index` arg of `call-graph`,
`code-facts`, `dependency-graph`, `excerpt` and `where-used` — in core and compact. Data of a kind not
yet at hand comes from a script that stores it, in an earlier call. Nothing checks a kind at a run:
it is words for the model. A test of the library fails where an arg that takes another script's
result — its name (`development.js's development_uri`, `the corpus script`) or a URI field another
script answers (`index_uri`) — has no kind, where a kind an arg takes is stored by no shipped script,
where a script that answers such a field lacks its `@stores`, or where the two families differ.

**Served only under `--allow-workaround`.** A workaround script (the group `workaround`) is
served only where the server was started with `--allow-workaround` (`MCP_ALLOW_WORKAROUND`, YAML
`script-runs.allow-workaround`; on top of any set and profile), whatever it does — an SQL or RFC
read, a temporary class, a temporary link: without it none is listed, found by `FindScript`, run or
offered as a prompt (owner, 2026-12-28; script signing will later compensate its weak sides).

**What a run does here.** A workaround script reads by one of several ways, in order of preference:
the SQL read where it is served to scripts, a function module over the run's RFC destination where
the operator's allow list holds it (`rfc.allow` in the config file), a temporary helper class where the server
allows temporary objects (`--allow-workaround`). Its catalog block and `FindScript` say, for
this server, which way it takes and whether a run only reads — "Here it reads only, over RFC with
RFC_READ_TEXT." — or creates a class: "Here it reads through a temporary class of its own, which this
server's settings allow, and leaves every existing object as it is: creates it in $TMP under the
prefix ZCL_TMP_, runs it, and deletes it at the end." Where the server gives none of its ways, the
script is not listed and its prompt is not offered (owner, 2026-12-23): start the server with what one
of its routes needs — `--enable-data-tools`, the module in `rfc.allow`; a temporary class is given
by `--allow-workaround` itself, on premise.
`--set ro` or `rw` is no condition of its own: it counts only through the tools it serves.

The groups are `analysis` (reading code), `development` and `support`, and `workaround`,
which holds the scripts of the workaround guides. Today `analysis`, `development` and `workaround` hold
scripts; `support` holds only its intro, and a group with no script is not listed.

### What a script answers

**Every answer names its route.** `routes` is the list of the ways that gave the answer, at the top
or in its `summary`: `adt` (this server's own tools), `sql` (SAP's tables by the SQL read),
`rfc-table` (`RFC_READ_TABLE`), `rfc` (another function module), `temporary-class` (a temporary
class), `library` (the resources of an earlier run alone). A script with several ways of one kind
names each (`rfc-read` and `rfc-write`). It tells what the facts rest on, and which permission was
used. The sections below name `routes` where a script can take more than one.

Each script answers what its header declares, said in its description and in its catalog block: a
script may store resources, return a plain value, or return nothing. A script returns `{ summary,
data }`: `summary` what the task needs, `data` the rest. The run measures the answer against the
server's threshold (`--script-answer-max-kb`): at or below it the model gets it whole; above it the
model gets the `summary` and `data_stored`, the session resources that hold the `data`, read with
`ReadResource`. A script stores a resource itself only for what another script reads next. The
analysis scripts do: the code and the tables they read stay in session resources. Their `summary` opens
with `unread` where something was not read — `{ what, why }` each, one entry for each kind of gap,
naming all it concerns —, then has counts, the URIs a chain passes on, `resources` (each resource it
wrote, `{ uri, holds }`) and `next` (the steps that read on: `{ read: <uri>, for }`, or `{ run: <script
URI>, args, for }` with the arguments ready); their `data` is the result in short, so a small one
needs no further read. The library's unit tests check every run of a shipped script against its header
([the library README](../../script-library/README.md#what-a-script-answers)).

### analysis

Nine scripts: `development`, `corpus`, `dependency-graph`, `call-graph`, `code-facts`, `excerpt`, `where-used`, `classes` and `read-sapscript-form` (a SAPscript form whole and the texts it includes, answered `{ summary, data }`), each in a core and a compact version
(the compact `corpus` reads through `HandlerSearch` `package_tree` and `HandlerRead`), and one composing script per use
case that runs them in one run — `development-overview` and `impact-analysis` —, listed only where a
script may run a script (a nesting depth of at least 1), and `collect-facts`, which runs
`development-overview` and `code-facts` and is listed where the nesting depth is at least 2 (the default is 3). The catalog
`mcp-abap://library/analysis` carries the text below.

Scripts that analyse ABAP code without bringing it into the conversation. Each reads what it needs,
writes what it finds to resources of this session, and answers only what to read next: its counts,
`resources` — each resource it wrote with one line saying what it holds — and `next` — the steps
that read on, each a resource to read (`read`) or a script to run (`run`) with its arguments ready
(`args`), and what it is for. The corpus also writes an overview — each object it read by its role,
with the URI of its own resource —: read the overview, then the one object's resource you need, or
find lines with `excerpt`; never read the code again from SAP. Read a
resource with `ReadResource` when you need its content, or find one with `ListResources` and a
`query` (a resource of one object is described `<TYPE> <OBJECT> / <level> <PART>: <what>`, one of
a whole analysed set `<name of the set> / <what>`).

**Running the scripts from a script of your own.** `mcp.call` answers a tool's result, `{ content:
[{ type: 'text', text }], structuredContent?, isError? }`. A tool with a `detail` argument answers
`terse` text by default (`# name value` lines, then tab-separated rows) and JSON text with
`detail: 'medium'` or `'full'`; where it also sends `structuredContent.answer` with
`kind: 'answer'`, its `data` is the typed answer at `full`, the medium text's JSON at `medium`, and `{ text }`, the terse text, at `terse`. Any other tool answers JSON text (the scripts
guide says the same). For a run tool and `ReadResource` the data is the JSON in `text`. `ReadResource` answers the
resource with its metadata, `{ uri, description, kind, mime_type, bytes, text }`: a JSON resource's
content is the JSON in that `text` again. A run tool answers the run, `{ handle, state, result,
… }`: a script's answer is its `result`. Three helpers cover it (compact: `HandlerScript` `run` for
`RunScript`, which answers `{ runs: [ … ] }`, one script as a list of one):

```js
const data = (answer) => {
  if (answer.isError) throw new Error(answer.content[0].text);
  return JSON.parse(answer.content[0].text);
};
const read = async (uri) => {
  const resource = data(await mcp.call('ReadResource', { uri }));
  return resource.mime_type === 'application/json' ? JSON.parse(resource.text) : resource.text;
};
const run = async (script_uri, args) => {
  const ran = data(await mcp.call('RunScript', { script_uri, args }));
  if (ran.state !== 'finished') throw new Error(JSON.stringify(ran));
  return ran.result;
};
// const answer = await run('<script_uri>', { … });   // a library script's answer
// const overview = await read(answer.overview_uri);   // a resource it names
```

Every script spreads its independent calls over the run's session keys, `0` to
`mcp.parallelCalls` − 1 — the server's bound of calls in flight per run — and takes no argument for
it. An error of a tool ends the run with that error.

#### development

Answers: what one development is — its packages, namespace and transport requests, and its
members — written to one resource, `<name> / development`. Use it first when the analysis is of a
development: `corpus` and `where-used` take its URI as `development`.

- **Around**, one or both: `root` (`{ type, name }`, as the corpus takes it) and `packages`; with
  `transports` and `namespace` (each optional). By default the packages are the root's main package
  (the top package above the root's package, below its structure package) with all subpackages,
  the requests those of the root's version history, the namespace the root's (`/NS/`, `Z`, `Y`; standard SAP has none). A standard
  root (no namespace) has no package by default either: SAP's packages are no development, so
  without `packages` its development has no member.
- **Members**, each with its kind and the requests that list it:
  - `own` — an object of the package hierarchy (one read of the packages' contents), or one of the
    requests in the namespace (an object merely locked with the development's is not);
  - `enhancement` — an enhancement implementation among them, with its tool by its ADT type:
    `HOOK_IMPL` for `ENHO/XHH`, a source code plugin, `BADI_IMPL` for `ENHO/XHB`, a BAdI
    implementation, else `null`. One of another type — a class enhancement, or another kind ADT
    has no read for — is a gap `enhancement_unread`. Each of the others also carries, from its
    metadata, the objects it names with SAP's usage code, its BAdIs with their implementing classes
    and what it changes (`changes`: the object it hooks, else its enhancement spot); one whose
    metadata SAP refused is a gap `enhancement_objects_unread` that names it;
  - `modification` — a standard include or program of its requests, with each block the
    Modification Assistant marked (`*{ INSERT|REPLACE|DELETE <request> <n>` … `*}`, read by plain
    code): its kind, lines and request.
- A function module a request lists is its function group, a member with that request.
- **A mark counts only when its request is in the system and is the development's** (one of its
  requests, or a task of one). A mark of a request not in the system is a trace of a patch and is
  dropped; a mark of another development's request is dropped from the members and listed at the
  boundary as `foreign-modification`; a mark of a request SAP refused to answer is dropped as
  unread, and the request is a gap: it may well be in the system. Each request a mark names
  is read once, and a task is known by the request it is on; where one is of another development,
  the development's requests are read once too, as one given may itself be a task. `markers` counts the marks found, counted, and dropped by each rule.
- **A patch is not the development.** A standard object of its requests (outside the namespace)
  with no counted modification — a note's correction, say — is neither a member nor a gap. Each
  request with such objects is one entry of `dropped_requests`: the request, how many of its
  standard objects there are and were dropped, whether all were, and why (`no_marks`,
  `patch_marks`, `foreign_marks`, `unread_marks`, `marks_not_read` for any entry but an include or a program,
  `read_failed`: its source was refused, a gap that names it; `corpus` reads it again).
- **`name`** (optional) names the development; by default the root, else `DEVC <first package>`.
- Example: `{ root: { type: 'PROG', name: 'ZMY_REPORT' } }`, or
  `{ packages: ['ZMY_PACKAGE'], transports: ['DEVK900123'] }`.

The resource is JSON `{ name, development, members, boundary, markers, dropped_requests,
requests_checked, request_entries, modified_sources, source_outcomes, gaps }` (`modified_sources`:
each modified source with the code of its blocks; `source_outcomes`: what each source read came
to); `summary` has its URI and its counts, `data` its `members` and `boundary`. Give the URI as `development` to any script below that
takes one; `corpus` and `where-used` carry its gaps on as their own. It is the development as it was
when the script ran: after a change in the system, run `development` again.

`gaps` names what could not be read, by its `code`: `package_unread`, `contents_unread` (a package
SAP refused to list), `not_loaded` (a node of a package SAP listed without loading it),
`transport_unread`, `incomplete_object` (an entry of a request without its name or type),
`function_group_unread` (a function module of a request whose group was not found),
`versions_unread`, `package_lookup_failed` (the root's package could not be looked up), `read_failed`
(a modified source), `enhancement_unread`, `enhancement_objects_unread` and `modifications_unknown`: a
development given by packages or a namespace with no transport request known. Modifications are found
through the entries of its requests alone, so none is looked for; give `transports`.

#### corpus

Answers: what code does this package, this set of objects, this development (a transport
request), or everything one report or object reaches hold — unit by unit. Use it before any analysis that reads code, so the code is read from
SAP once and kept in resources.

- **Scope**, one of five:
  - `root` — **the way to start from a single report or object** (`{ type, name }`, `type` one of
    `CLAS`, `INTF`, `PROG`, `FUGR`, or `FUNC` for a function module): the corpus reads the root,
    then every object its code names statically — a function module's function group, the
    program of `PERFORM … IN PROGRAM`, the program of `SUBMIT`, the classes and interfaces it calls
    or uses, the program of a report's logical database — and so on, **inside the development to
    the full closure, and exactly one step outside it**: an object outside the development is read
    as its outline alone (its elements and the signatures its outline answers — what an edge to it
    needs), marked a boundary, and nothing it uses is followed. `depth` (optional) stops it earlier.
    The root's logical database belongs to the root: it is read whole with it (its units are
    resources) and its own calls are followed one step, though it stays outside the development
    (`in_development: false`).
  - **A standard root** (no namespace: an SAP report or class) has no development of its own
    unless `packages`, `namespace` or `development` give one: SAP's packages are no development
    (a standard package such as a report's can hold hundreds of objects that call each other). So
    the walk reads the root and its logical database whole, and what the root calls — function
    groups, classes, programs, its own package's included — whole too (`called`, outside the
    development), each not followed: what a called object calls is not read. What the logical
    database calls is one step outside, as outlines. A report and its includes, its logical
    database, and the code of what it calls: what explaining the report needs.
  - **The development the walk stays in** (with `root`): `development`, the URI `development`
    answered, or else `packages`, `transports` and `namespace` (each optional), computed here as
    `development` computes them. An object is inside the development when its package is in the
    package hierarchy, or when it is in one of the development's transport requests **and** in its
    namespace (an object merely locked in a request with the development's is not). Each object is
    read once; one that cannot be read is a gap and the walk goes on. A
    call whose target is held in a variable is not followed: it stays a candidate. An `INCLUDE` is
    read with its main program. The names of one hop are resolved together (core: one
    `DescribeByList`; compact: one search per name, sent together in batches);
  - `development` alone — **a development's own code**: the URI `development` answered; its own
    objects of code are read, with its modifications and enhancements as below. A corpus index is
    no development and is refused;
  - `transport` — the objects of a transport request (or task). An entry for
    a part of a class (a method, a section) reads the class; one for a function module, its
    function group; an entry of another kind is named among the objects not read;
  - `package` — a package's classes, interfaces, programs and function groups; with
    `subpackages: true`, its subpackages' too;
  - `objects` — a list of `{ type, name }`, `type` one of `CLAS`, `INTF`, `PROG`, `FUGR`; one given
    twice is one.
- **What a development changes in standard SAP** (with `root`, or `development` alone): a
  standard object is never part of the development, but the change it made is: `in_development` is
  `false` for the object, `true` for the modification. With `transport`, `package` or `objects` no
  development is computed, and no modification is looked for.
  - A **modification**: each standard include or program in the development's requests is read
    once, and each block the Modification Assistant marked with a request that counts — in the
    system, and the development's, as `development` checks it (a development URI's blocks
    and checks are reused, no source read again but one `development` could not read) — is a development unit, `<TYPE> <OBJECT> / modification <line>: <KIND> <request>`; the
    rest of the object stays one step outside. In a source the corpus reads whole its lines stay in
    the units that hold them and make no second unit. A function module's own include
    (`L<group>Unn`) is read as the module: a block marked there stays in the unit of the one
    module of that group whose code has its lines at its line numbers, with no read more; where
    none or several have them, the block is a unit of its own. `modifications`, in the index and in the
    resource, lists every block either way: `{ kind, request, first_line, last_line, held_by }`,
    `held_by` the units that hold it with their URIs and lines. A source marked only by another development's
    requests is listed outside as `foreign-modification`, no code read; a mark of a request not in
    the system is dropped. A standard object with no counted block — a change not marked, a
    note's correction, a function module or method (their marks are not read) — is not the
    development: it is counted in `dropped_requests`, one entry per request, not a gap.
  - An **enhancement implementation** of the development's requests or package hierarchy:
    - a source code plugin (`HOOK_IMPL`): read through the objects it hooks — those read whole, as
      below, and those one step outside —, else by its name (`GetEnhancementImpl`; on compact `HandlerRead`
      `ENHANCEMENT_IMPLEMENTATION`), each a development unit
      `ENHO <NAME> / enhancement <NAME>: full code`, linked to the object it hooks where that is
      known (the hooked object, or the one its metadata names; one that hooks several places is listed
      once for each, equal code kept once, with the first, and each different code as a part of its
      own, `enhancement <NAME> (2)`); one the hooked object's read gives
      no source of is read by its name, and one no read answers is listed unread, a gap;
    - a BAdI implementation (`BADI_IMPL`): listed, linked to its enhancement spot, with
      `implementation`, its implementing classes, each read whole as an object of the development; its
      metadata names them, and where SAP refused it that is a gap;
    - SAP's package list files every kind as a class enhancement, so the search names the kind of each;
    - one the search names neither — a class enhancement, or another kind ADT has no read for: listed
      unread, a gap `enhancement_unread`.
- **With a root alone** the development is worked out from the root and only bounds the walk. Of its
  changes the corpus holds those of an object the walk read, and an enhancement whose target is not
  known. The others are named in the index, `changes_elsewhere`, each with its kind, what it changes and,
  of a modification, its blocks. To read them all, give the development (`development`, `packages`,
  `transports` or `namespace`).
- **What hooks into the code read whole**, in every mode: the source code plug-ins of each object
  read whole, whoever owns them, listed by its main source (or class) for all objects in one call.
  Those hooked into its includes are not read — SAP parses the whole program for the list of each
  include —: one gap `include_enhancements_unread` of the object, `includes` how many it has. One of
  the development's own is read by its name all the same.
  Each is a unit of its own (level `enhancement`), never part of its host's code, with
  `enhancement`, its name; `in_development`, `true`, `false`, or `null` where nothing read tells;
  and `hooks`, the places it stands in: `{ object, include, line, option, mode, replacing }`.
  A place SAP did not tell has `null` in the last four, one told without its position `null` in
  `line`; both are a gap `enhancement_places_unread`.
  A host whose list SAP refused is a gap `enhancements_unread`.
- The index marks modifications and enhancements `kind: modification | foreign-modification | enhancement`, with
  `changes`, the object they change (or the spot), and keeps `markers`, the marks' counts, and
  `dropped_requests`.
- **`name`** (optional) names the corpus; by default `<TYPE> <root> and what it reaches`,
  `TRANSPORT <request>`, `DEVC <package>`, or the first object.
- Example: `{ root: { type: 'PROG', name: 'ZMY_REPORT' } }`, or
  `{ development: '<development_uri>' }`, or
  `{ transport: 'DEVK900123' }`, or
  `{ package: 'ZMY_PACKAGE' }`, or
  `{ objects: [{ type: 'CLAS', name: 'ZCL_MY_CLASS' }, { type: 'PROG', name: 'ZMY_REPORT' }] }`.

It reads each object's outline and all its units of code in one call — an include, the outline and
the place of a unit are asked once, an object's includes together: every method
implementation (a local class's too), event block, FORM, dialog module and function module, whole.
Readable elements of other kinds (a class's definition and sections, a macro) are no units of their
own: `not_units` counts them by kind. An event block
that holds an `INCLUDE` is read across it, piece by piece.

The code outside those units is kept too, so every line of a source read is in one unit. The sources
of an object are its own (a program's main source, a function group's main program, a class, an
interface), every include a program or a function group names — whoever owns it, a logical
database's and a standard one among them —, and the four local includes of a class. What no method,
event, FORM, module or function holds of a source is one unit of level `declarations`, its
`segments` the lines in that source: the `REPORT` statement, global declarations, a selection
screen, macros, code before the first event, the definition of a class with its sections, the whole
text of an interface. The include `…TOP` comes first, the others after the units. An include several
programs share is read once. An include of a function module (`L<group>Unn`) is the module's own
unit and is not read again (`module_includes`). An object one step outside stays an outline.

A program's logical database is read from its metadata. Where one of these reads
fails — the one of its units too — or the outline names a part SAP refused, that is a gap of the
object and the rest of it is kept, its outline and declarations above all; an object whose outline fails is a gap, and the other objects are read.

What one request can carry goes to SAP together (a read envelope; on compact a batch), divided
evenly over the run's parallel calls: the modified sources and, where there are more
objects than parallel calls, their sources and metadata; on compact also the requests
and the searches. With fewer objects each is read on a parallel call of its own, its sources in one
request; an object of many sources — at least twice as many as the run has parallel calls — is read
after the others, its sources then divided over as many parallel calls as get that many reads each,
the sources of all such objects together; such an object writes the code of its units over the
parallel calls too, each of them its share when there are several, in the same order. Where such a request is refused whole, its reads go one by one; a read SAP
refused by itself is not asked again. The
enhancements of all the hooked objects are one call; on compact their places are one read for each
host that has some.

Its `summary` is `{ unread?, index_uri, overview_uri, candidates_uri, objects, units, written, candidates,
gaps, objects_unread, resources, next }` (`objects_unread`: how many objects of the scope hold no code
this reads): the URIs of the corpus index, of its overview and of the dynamic-call
candidates, counts, `resources` (the three, each with a line saying what it holds) and `next` (the
overview and the root's own resource to read, `excerpt`, the graphs and `where-used` with their
arguments ready). Its `data` is `{ objects }`, the objects of the overview, each by its role with its
URI; the units, hop by hop, are in the index.

It writes:

- `<TYPE> <OBJECT> / <level> <PART>: full code` for each unit, `level` one of `method`, `event`,
  `form`, `module`, `function`, `declarations` (a method of a local class is `<CLASS>=><METHOD>`; a repeated event block is
  `<EVENT> (<n>)`), the unit's lines as SAP holds them, each behind its number in its include
  (`196: code`, as the tools answer a part), a line `## <INCLUDE>` before the first line of each
  include (a class's local part as `<CLASS> (testclasses)`): the number and the include are what a
  tool reads that line by; `…: incomplete code` instead for an event
  block read across an `INCLUDE` SAP did not answer, the gap in the index;
- `<TYPE> <OBJECT> / object <OBJECT>: outline and units` for each object, as JSON: its elements,
  the declarations the outline answers, and its units — each with its URI and description, its
  level, part, whether it is complete and its segments (each piece's include and lines) —,
  `sources` (each source read with its count of lines), `module_includes` and `not_units`;
- `<corpus> / dynamic call candidates`: JSON `{ corpus, candidates }`, each candidate the unit,
  the line in the unit (and in its include), the statement and its kind — `CALL FUNCTION <var>`,
  `CALL METHOD (…)`, `PERFORM (…) IN PROGRAM`, `SUBMIT (…)`, `CREATE OBJECT … TYPE (…)`: a call
  whose target is known only at run time;
- `<TYPE> <OBJECT> / object <OBJECT>: outline, outside the development` for each boundary object
  (with `root`): its elements and declarations, no unit;
- `<corpus> / corpus overview: the objects by role, each with the URI of its resource`, small, to
  read first: JSON `{ corpus, index_uri, candidates_uri, roles, objects }`, each object `{ role,
  object, uri, holds, includes? }` — `role` one of `root`, `logical database`, `own` (the
  development's), `function group called`, `class called`, `interface called`, `program called`
  (read whole with a standard root), `function group outside`, `class outside`, `interface
  outside`, `program outside` (outlines), `object` (without `root`), `modification`, `foreign-modification`,
  `enhancement`, `foreign-enhancement` (a plug-in of others in code read whole);
  `uri` its own resource (its outline and units, each unit with the URI of its full code); `holds`
  one line (its units, or outline only, and the reference that reached it); `includes` the
  includes its units are read from (a function group's main program as `SAPL<group>`) — so one object's
  code is one read of a known URI;
- `<corpus> / corpus index`: JSON listing each object's resource with its URI and description, its
  count of units, its **package**, its **hop** from the root (0 outside `root`), and
  **`in_development`** and **`boundary`** — so the scope and the edge of the development can be
  seen without reading a unit —, with `root` the `development` (its packages, namespace, requests
  and the objects they carry), a program's `logical_database` (with
  `logical_database_program`) (with `root` also the reference that reached it; the names no search
  found, in `not_followed`; `by_depth`), the candidates' URI, the objects not read (a table, an
  include, …) and the gaps (a unit, or an `INCLUDE` of one, SAP did not answer, with SAP's error;
  a part of an outline, an object, a package, a node of a package or an entry of a request that was
  not read; an object whose package could not be looked up, `package_lookup_failed`: whether the
  development holds it is not known; the gaps of the development it was given). Every resource the corpus wrote is
  reached from it: the objects' resources name their units.

#### dependency-graph

Answers: which object uses which, among the corpus's objects and towards the objects they name.
Use it for impact and order: what a change of an object may touch, what to read or transport
together.

- **`index`**: the URI of a corpus index.
- **`development`** (optional): a development URI; each node is then marked `in_development` by
  that development rather than by the index (a modification or an enhancement keeps the corpus's
  mark), and the graph keeps it.
- Example: `{ index: '<index_uri>' }`, or `{ index: '<index_uri>', development: '<development_uri>' }`.

The edges come from the code of the units and the outline's declarations: static method calls and
attributes (`ZCL_X=>`), `NEW`, `CAST`, `CREATE OBJECT … TYPE`, `TYPE REF TO`, `CALL FUNCTION` with a
literal name, `SUBMIT`, `PERFORM … IN PROGRAM`, `INCLUDE` (not of the includes SAP writes for a group's function modules), `INHERITING FROM`, `INTERFACES` — each
member of a chain (`CALL FUNCTION: a, b.`) and each expression inside a string template. A reference
to a built-in type (`TYPE REF TO i`) is no edge. A name
reaches only an object of a type its statement allows (`SUBMIT` a program, `INTERFACES` an
interface, `ZCL_X=>` a class or an interface). A local class's name is no class edge, and hides no
program or function of that name. The dynamic part of a call — a name held in a variable,
`(lv_name)` — is no edge; the statement's other names are. An enhancement implementation has an edge
`enhancement` to what it changes, and a BAdI implementation an edge `implementation` to each of
its classes; where it also uses that object by name, the one edge has both kinds and the sites. A
function group's main program (`SAPL…`, `/NS/SAPL…` in a namespace) stands for its group, and a
function module for the group whose outline names it, read whole or not.

Its `data` is `{ uses }`: each object that uses others, `{ object, uses: [{ object, kinds }] }`. Its
`summary` is `{ unread?, graph_uri, overview_uri, nodes, edges, gaps, … }`: the URIs of the graph and of its
overview, and counts. Read the overview first, `<corpus> / dependency graph overview`: every node with
`slice` — the URI of its slice and its uses and users counted, `null` for a node with neither — and
`incomplete_units`. A slice, `<corpus> / dependency graph of <TYPE> <NAME>`, holds the node, `uses`
(the edges from it), `used_by` (the edges to it) and its `gaps`; each edge has `at`, its place among
the graph's edges. The overview and the slices hold the whole graph, so no reader needs it whole.
A slice the store refuses whole is stored in pieces (see "A record in pieces" under `where-used`).

It writes `<corpus> / dependency graph`: JSON `{ corpus, index_uri, nodes, edges,
incomplete_units, gaps }` — a node read whole has its `units` by kind, counted, and a class or an
interface its `definition`: `{ superclass, interfaces, public_methods }`; `incomplete_units` the units the corpus could not read whole, read as far
as they go; `gaps` what it could not read, as its index lists it: an object named there is missing
from the corpus, not outside it. A node is
`{ id, type, name, in_corpus, unread? }` (`unread: true` an object the corpus could not read; `id` `<TYPE> <NAME>`, or the name alone where the code does not
tell a class from an interface); an edge is `{ from, to, kinds, sites }`, each site a unit and its
line. A line the development modified in a standard object is the development's: its site and the edge have
`in_development: true`, while the object's node stays outside.

Where the store refuses the whole graph for its bound of one resource, the run goes on: `graph_uri`
is absent, `not_stored` holds the gap `graph_not_stored` with the store's words, and the overview
says the same.

#### call-graph

Answers: which unit calls which — method, event block, FORM, function module. Use it to follow a
flow through the code, or to find what reaches a unit.

- **`index`**: the URI of a corpus index.
- **`development`** (optional): a development URI; each node is then marked `in_development` by
  that development rather than by the index (a modification or an enhancement keeps the corpus's
  mark), and the graph keeps it.
- Example: `{ index: '<index_uri>' }`, or `{ index: '<index_uri>', development: '<development_uri>' }`.

The calls come from the code of the units: `PERFORM` (in the same program, or `IN PROGRAM`),
`CALL FUNCTION` with a literal name, static method calls (`ZCL_X=>M( )`, `CALL METHOD`), and calls of
the class's own methods (`M( )`, `me->M( )`) — in each member of a chain and each expression inside
a string template. A report's `GET <node>` event has an edge to its logical database's
`PUT_<node>` form (kind `logical-database`), the program the corpus read from the report's metadata. A call through an instance reference (`lo_x->M( )`) is listed as unresolved,
since its class is known at run time. The dynamic part of a call — a name held in a variable,
`(lv_name)` — is no edge; the statement's other calls are. A chain member's call is at the member's
own line.

Its `data` is `{ calls }`: each unit that calls others, `{ unit, calls }`. Its
`summary` is `{ unread?, graph_uri, overview_uri, nodes, edges, unresolved, gaps, … }`: the URIs of the graph and of
its overview, and counts. Where the store refuses the whole graph for its bound of one resource,
`graph_uri` is absent and `not_stored` holds the gap `graph_not_stored`; the overview and the slices
are written as always. Read the overview first: each object of the corpus with its units, its
calls and its callers counted, the number of its parts not read (`gaps`) and the URI of its slice;
`unread`, the objects it calls that the corpus could not read, each with its slice and its gaps; and
`outside_uri`, the objects it calls outside the corpus, each with its slice. A slice is
`<corpus> / call graph of <TYPE> <OBJECT>: its units, its calls and its callers` — JSON
`{ object, units, nodes, calls, called_by, unread?, gaps? }`: `nodes` its units as the graph records
them (`implementation`, `searched_to` and the other members of a node), every object with a unit
having its slice, one whose units call nothing and are called by none too; the edges from its units
and to them (unresolved calls and calls of an unread target marked), `gaps` what was not read of it
and of what it calls. "Who calls X" is one read of X's slice, not of the whole graph. A slice the
store refuses whole is stored in pieces (see "A record in pieces" under `where-used`).

It writes `<corpus> / call graph`: JSON `{ corpus, index_uri, nodes, edges, unresolved,
incomplete_units, gaps }`, `gaps` what the corpus could not read, as its index lists it. A node is a unit, `{ id, object_type, object_name, level, part, uri, in_corpus,
complete }`, its `id` the unit's
description up to the colon (`CLAS ZCL_X / method RUN`); a target outside the corpus is a node with
`in_corpus: false` and no URI; one the corpus could not read, an object or a unit its `gaps` name,
has `unread: true` too. An edge is `{ from, to, kind, sites }`, each site a call: `{ line, include, include_line }`, the line
of the unit, the include it is in and the line there; an unresolved call carries the same.
A line the development modified in a standard object is the development's: its site and the edge have
`in_development: true`, while the node of the unit that holds it stays outside.

A static method a class inherits is the one of the nearest superclass in the corpus that has it.
Where the superclasses lead out of the corpus before that, the node has `implementation: null` and
`searched_to`, the class the search ended at: who implements it is not known.

#### code-facts

Answers: what a specification is written from — the inputs, the database tables and their fields, the
messages, the authorization checks, the calls outside, the outputs, the events, the conditions and
the screens of the code — as finished tables, each row with its include, its line and the statement.
Use it in place of reading the code for these facts: the code it reads from the corpus's resources.

From SAP it reads the texts and the dictionary, each object once and only what the rows need: the
text elements of the objects with a selection field or a text symbol, in one call each with the
parts the rows need, the message classes their messages name, and the fields of the tables a field
is named of.

- **`index`**: the URI of a corpus index.
- Example: `{ index: '<index_uri>' }`.

A statement in a source code plug-in gives rows like any other, `enhancement` naming the plug-in,
`include` and `line` those of its own source.

Each table is a resource of its own, `<corpus> / facts: <table>`, as text to read: how many rows it
has, of each kind, what its columns hold, then a tab-separated line a row under a heading that names
the unit and the include, the headings being the resource's outline. `enhancement_calls`, which
`read-enhancements` takes by its URI, is JSON `{ corpus, index_uri, table, columns, macros?, rows }`.
The rows of every table are in the answer's `data` too, for a script. Every row has `object`, `unit`, `include`, `line` and
`code`, the statement as written; a chained statement gives a row per part, on the part's own line.
`<object> / <unit>` is the unit's id `excerpt` takes; `unit` is `null` for a declaration of the
outline no unit holds. A row of a line the development modified in a standard object has
`in_development: true`. The tables and their own columns:

- `inputs` — `PARAMETERS` and `SELECT-OPTIONS`; the parameters of function modules and public methods
  (`of` the method or module, `direction`); the files opened to be read (`OPEN DATASET … FOR INPUT`,
  kind `file`): `kind`, `name`, `type`, `obligatory`, `default`; `text`, the selection text of a field,
  with `text_from: dictionary` where it is the dictionary's; `screen` and `block`, what a field of the
  selection screen stands in;
- `selection_screen` — the layout of the selection screens in the order of the code: `kind` (`screen`,
  `block`, `tabbed block`, `tab`, `button`, `function key`, `comment`, `include`), `name`, `title`; a
  title held in a variable (`title_from`) has every text the code gives it in `titles_given`, with its
  place; `opens_screen` of a tab, `screen` and `block`, what the element stands in; a call of a macro
  the report's logical database defines (in its include `DB<name>SEL` and the includes there) has the
  row of the statement it puts there, `stands_for`; the logical database's own fields are in no row,
  which the head of the table says;
- `data` — each table or view with its `access`: `read` (after `FROM` and every `JOIN`, subqueries
  too), `insert`, `update`, `modify`, `delete`; `cluster` for a data cluster. A statement on an
  internal table is none. `unproven` marks a write whose words serve both (`MODIFY x FROM wa`)
  and whose name the code read does not declare. Each such name is asked of the dictionary once,
  with the fields, and the mark stays: the statement may write an internal table of that name. Its
  gap says what the dictionary has: a table of the database of that name (`TABL/DT`) is evidence,
  not proof, and the fields the code names of it are listed; anything else is no table of the
  database; no answer is told in SAP's words, and no field is listed for it;
- `fields` — a row is a field the code names of those tables, not a statement: `table`, `field`,
  `description`, `data_element`, `type`, `length`, `decimals`, `key` as the dictionary has them, and
  `places`, each with its object, unit, include, line and `clause` (`SELECT`, `ON`, `WHERE`, `SET`,
  `GROUP BY`, `HAVING`, `ORDER BY`, or `by name` for `TABLE-FIELD`). `SELECT *` is a row with
  `all_fields: true`, a list or a condition in a variable one with `dynamic: true`; neither lists the
  fields of the table. A name without its table that two tables of a join have is a row of each, `or`
  naming the other. A component of a variable that has the type of a table is not followed;
- `messages` — `class`, `type`, `number`, `text` as the message class has it; a message with no class takes the one of the program's
  `MESSAGE-ID` (`class_from`); `free_text` for a text in place of a message;
- `authorizations` — `authorization_object` and its `fields`, each `{ id, field }` or
  `{ id, dummy: true }`;
- `external_calls` — RFC with its `destination`, background and new tasks, update task, `SUBMIT`,
  transactions;
- `function_calls` — every `CALL FUNCTION`, from any unit: `name`, `destination` where given, `mode`
  (`in update task`, `starting new task`, `in background`); one with either is in `external_calls` too;
- `enhancement_calls` — where code of others can change what the program does: `GET BADI`, `CALL BADI`,
  `CL_EXITHANDLER=>GET_INSTANCE` and the methods called through its instance, `CALL CUSTOMER-FUNCTION`:
  `badi` where the code proves the name (the declaration of the handle, a literal `EXIT_NAME`), else null
  and a gap; `handle`, `method`, `filters`, `interface` of a classic BAdI, `number` of a customer function;
- `outputs` — what the code puts out, each with its `kind` (`list`, `alv`, `control`, `file`, `form`,
  `mail`, `idoc`, `log`, `print`) and `target`; a list is one row per unit, `lines` naming each `WRITE`.
  What an output is, the system says:
  - an object, by the superclasses of its class, the class a variable is declared with included: one
    that comes from `CL_GUI_CONTROL` is on the screen, an `alv` where the grid or the ALV tree is among
    them, else a `control`; a container and a timer show nothing of their own. `inherits` names the
    superclasses. Those the corpus does not hold are read from SAP, the classes of one level in one
    request; one SAP does not answer is the gap `superclass_unknown`, with the places;
  - a function module, by the code the corpus holds of it. By name are known only those of SAP whose
    code does not show what they put out (the ALV's call interface, the download to the frontend, the
    form modules, sending by SAPoffice, IDocs, saving the application log), and the classes that are
    no controls (`CL_SALV_…`, `CL_BCS`). A module the corpus does not hold is named as not followed;
  - `field_catalog` of an ALV: what its field catalog is made from, each `{ structure, by, include,
    line }` — by the function module that makes it out of a structure or the statement that adds
    columns (`structure: null`; `structure_from`, the variable that holds the name), followed through
    forms, methods, function modules and shared variables; empty where the code read does not tell;
  - `through`, where the corpus was read from a root: the calls that lead from the root to the output,
    one way of them, each `<include> <line>: <what it calls>`; empty for the root's own code outside
    procedures, `null` where no call read leads to it. A step ending `, by …` is no call in the code:
    a form named in a text, an event of the system, or a module of a screen, whose flow logic is not
    read;
  - `steps`: how many calls `through` has;
  - `part_of`: the output whose own function module or class holds this one.
  The outputs the root leads to come first, the fewest steps before the others: the program's own
  before those of the services it calls. `evidence` counts them by steps. The calls that were not followed — a target held in a
  variable, code the corpus does not hold, a reference of an unknown class — are counted first in
  `evidence` and at the head of the table, and named in the gap `outputs_not_followed`. Function
  modules the corpus does not hold that are called only from code the root does not reach are counted
  there too, not named;
- `flow` — the events in the order a report runs through them, `calls` what each calls by itself;
- `conditions` — each `IF`, `ELSEIF`, `CASE` and `CHECK`: where a business rule may be;
- `screens` — each `CALL SCREEN`, `SET SCREEN` and `LEAVE TO SCREEN`, and the PBO and PAI modules.

A row whose statement names a text symbol (`TEXT-001`, `'a text'(001)`, one in a string template too) has its text in `text_symbols`; a list row of several lines has them of all its lines, and `text_symbol_lines` the lines that name each.

A name held in a variable is `dynamic: true`, the name null. A fact in a macro's definition is one
row with the `macro`'s name, and `macros` lists the places that call it. Method calls are
`call-graph`'s.

The corpus holds every line of the sources it read, the code outside events, FORMs, modules,
function modules and methods as units of level `declarations`. Where a source was not read, its
selection screen, macros or `REPORT` statement with its `MESSAGE-ID` give no row: the gap
`code_outside_units` names the lines and the includes that are not held. The other gaps: a write that
is `unproven`, a message without a known class, native SQL, a class whose definition is not
held (the parameters of its methods have `visibility: null`, those of a public method `public`), and the corpus's own. Where SAP refuses a read, does not serve it
or has no such text, message or field, the row stays, its text or description null, and the gap
(`texts_unread`, `text_missing`, `fields_unread`, `field_unknown`) has SAP's message and the places
`named_at`; a CDS view's fields are among what is not served.

Its `data` has the rows of each table that has any, by the table's name. Its `summary` is `{ unread?, evidence,
overview_uri, facts_uri, gaps_uri?, counts, gaps, … }`. Where the rows are stored, read the overview first:
each table with its URI and its rows by kind, and each object with its counts, its database tables by
access and its authorization objects. `facts_uri` is the list of the tables, their columns and all
macros, for a script.

#### excerpt

Answers: the evidence — the lines of code that show a point, each with its include and its line
there. Use it to quote code already read: it reads only the corpus's resources, never SAP again.

- **`index`**: the URI of a corpus index.
- **`take`**: a list, each `{ unit | include, from?, to?, pattern? }`:
  - `unit` — a unit's id as the corpus names it (`CLAS ZCL_X / method RUN`,
    `FUGR <group> / function <module>`), or its part's name alone (`RUN`, `<module>`) where one unit
    of the corpus has it (a name several units share is refused with their ids); `from` and `to` are
    lines of the unit, counted from 1; to take lines by the numbers its resource shows, give `include`;
  - `include` — an include's name, with its namespace where it has one (`/NS/INC`), a class's local
    include by its kind (`definitions`, `implementations`, `macros`, `testclasses`), or its URI; `from`
    and `to` are lines of the include;
  - `pattern` — a text a line must hold, case ignored (plain text, never a pattern language). Each
    such line comes with its whole ABAP statement: from the statement's first line to its full stop
    (a chained statement's too), so `PARAMETERS … MEMORY ID bil` comes with its `OBLIGATORY.` on the
    next line. With `pattern` and neither `unit` nor `include`, every unit of the corpus is searched:
    the search of code already read.
- **`format`** (optional): `json` (the default) or `lines` — plain text, the shortest to read or
  quote: each excerpt a line `# <unit>`, a line `## <include>` wherever the include changes, and one
  line per line taken, `<line>: <text>`.
- Example: `{ index: '<index_uri>', take: [{ unit: 'PROG ZMY_REPORT / event START-OF-SELECTION',
  from: 1, to: 20 }, { pattern: 'BAPI_' }] }`, or with `format: 'lines'`.

A unit's lines are mapped to their include and line through the unit's segments, so a line of an
event block read across an `INCLUDE` names the include it is in.

Its `data` is `{ excerpts }`, each `{ unit, lines }`, the lines written as with `format: 'lines'`; its `summary`
`{ excerpts_uri, excerpts, lines, … }`, the URI of the excerpts and their counts.

It writes `<corpus> / excerpts`: JSON `{ corpus, index_uri, excerpts }`, each excerpt
`{ take, unit, lines }` and each line `{ unit_line, include, include_line, text }`; with
`format: 'lines'` the plain text instead.

#### where-used

Answers: who uses an object, each use with its line number and its line of code — and, for a
development, what uses its objects, what uses those, and so on: the reverse dependency graph. Use it
to list every user of a class, a function module, an include, a table, …, and before a change, to
see what it may touch. The script collects all of it itself — SAP's where-used list, the sources of
the users, the lines — and builds the finished table: nothing is to be collected before it or read
from SAP again after it.

- **Targets**, one of two:
  - `index` — a corpus index: the classes, interfaces and programs of its development, and the
    function modules of its development's function groups, are the targets (with what its
    development changes) — a standard object it read only to explain them, called or an outline
    one step outside, is not (its users are not the corpus's), nor is one that only another
    development modified. A group's modules are its outline's, one whose source was not read too;
  - `targets` — a list of `{ type, name }`, `type` one of `CLAS`, `INTF`, `PROG`, `INCL` (an
    include), `FUNC` for a function module (named `GROUP|FM`, or with `group`, or its group found
    by a search), `FUGR`, `TABL/DT` (a table), `TABL/DS` (a structure), `TTYP`, `DTEL`, `DOMA`,
    `DDLS` (a CDS view), `VIEW/DV` (a dictionary view), `PROG/PX` (text elements, with `container`:
    `program` or `function_group`, whose they are; without it that target is a gap), or the ADT code
    of any other type the where-used list takes. A target
    given twice is one; a function module that is not found, or is in another group, is a gap and
    the other targets are searched.
- **The development** (optional): `development`, the URI `development` answered, or else
  `packages`, `transports` and `namespace`, as the corpus takes them; by default the index's (a
  corpus with a development), else the one around the first target. A user inside the development
  is followed to the closure; a
  user outside it is shown with its lines, marked a boundary, and its own users are not
  searched. A use in lines the development modified there has `in_development: true`.
- **`depth`** (optional) stops after that many hops of users.
- Example: `{ targets: [{ type: 'CLAS', name: 'ZCL_MY_CLASS' }] }`, or
  `{ index: '<index_uri>', depth: 1 }`.

Each hop asks where-used for all its targets — a function module in its `GROUP|FM` form,
never by its plain name first — in balanced groups, one call per group, the groups side by side:
as many groups as the run's parallel calls (`--script-parallel-calls`, 16 by default), never more
than targets. One call for many objects is one ADT batch, which SAP answers object after object, so
the groups are what runs in parallel; a group whose call fails is a gap `where_used_failed` for
each of its targets, the other groups' answers kept. A function module goes in a call of its own.
Each target's list is read once.

An include has its data and its types from the program it is part of, so a use in one is the pair of
an include and its main program, as SAP's list names it: `program` holds that program (a program
names itself; a function group is its `SAPL…` program). The list names one program of an include,
though it can be part of several; where it names no other, `program` is the include's own name. A
package the list leaves out is searched by the object's name; an include no search finds, as one of
a logical database, is given the package of its main program, which `package_of` names;
`package_unknown` where there is none.

Then the sources the usages are in are read, each once for the
hop whatever number of usages and targets it has, divided evenly over the run's parallel calls; each
sends its sources' reads in one request (a read envelope, in compact a batch). An include of a
function group is read alone, not its whole group. Read by themselves, since no such request takes
them: function modules, and in core type groups. No tool reads the source of a Web Dynpro component, an
enhancement and other types without a source tool: their lines are SAP's, below. Every line
that names the target — the whole word, in either case, outside a comment, a literal too — is a
use, `found_by: 'name'`. So the users are SAP's, the line is found by name: a use through a
variable of the target's type is not listed beside it. For a usage whose source does not name the
target, or could not be read, the lines are asked from SAP by the usages' own identifiers, four to
a call: `found_by: 'sap'`, with the `element` (a method) where SAP names one, whose own lines the
number counts. Where the source was read, the line is found from the element's first line and proved
by SAP's text: `line` is the include's own number. Where it cannot be proved, `line` is `null` and
`line_in_element` is SAP's number. Of the sources only the lines of the uses' statements are stored. The users that can themselves be used — classes, interfaces, programs,
includes, function modules, structures, tables, table types, data elements, CDS views — are the
next hop's targets; each is asked once.

Its `data` is `{ uses }`: for each target with users `{ target, uses }`, the rows below; empty where no
user is named. Its `summary` has `unread`, `evidence`, counts (`targets`, `users`, `edges`, `gaps`,
`boundary`) and URIs.
`evidence` says in sentences made from the run's counts what was established: what is missing, by
name, first; the list the users come from and whether it holds as many usages as SAP counts; how
many active sources were read of how many; how many lines were found and in which statements; and
where the knowledge ends — a use SAP's list does not hold is not looked for. `cautions` is there only
where one applies, with its number of lines: names that stand in a literal alone, lines of SAP's whose
statement is not known. A standard first target has no development of its own unless `packages`, `namespace` or
`development` give one: its direct users are shown and not followed.

**The uses, as rows.** `uses_uri`, where one target has users, is all its uses,
`<TYPE> <NAME> / uses: …`: JSON `{ target, rows, uses }`, one row per use in the order of SAP's list,
ready for a table — `{ type, name, package, include, line, code }`, a function module with its
`function_group`. `code` is the source's own line at that number, as written. The other lines of
the ABAP statement it stands in are beside it, each `{ line, text }`: `before` and `after`; a row with
neither holds the whole statement in `code`. The bounds are the statement's own, from its periods, its
chain colon and commas, its literals and comments. Of a chain (`INCLUDE: a, b.`) the row has the lines
of the keyword up to the colon and those of the part the use is in; `left_out` names the lines between
that belong to other parts, `{ first_line, last_line }`. `note` says what is not known: a line of SAP's
whose source was not read, a use not in code, a CDS source, native SQL.

`overview_uri`, where several targets have users or the users are in several packages, is small: each
target with its counts and the URI of its uses, whole and by the users' package, each with its size in
characters. Where it is there, `next` sends to it first, then to the package or object
needed; the whole list is the source for a script, or for a table a script makes. `gaps_uri`, where
something is missing, lists what and why. Read the uses or the overview; the graph is for a script.

A record in pieces: a list of uses, the gaps or the overview the store refuses whole for its bound
of one resource is stored in pieces — at its URI, `{ description, parts, not_stored? }`, the URIs
of its pieces in order, each the record's other members with `first`, `last` and its list's items
from `first` to `last`, halved until the store takes each (a list with no item has no piece); an
item the store refuses alone is left out, with the gap `piece_not_stored` naming it in
`not_stored` of the answer and of that list of parts. A slice of `call-graph` and of
`dependency-graph` is stored so too.

It also writes the whole record, `<targets> / reverse dependency graph` (`graph_uri`), `<targets>` the
corpus's name or the first target — where the store refuses it whole for its bound of one resource,
in parts instead (`graph_parts`, in order: the record without its `edges` — where the store refuses
that too, without its `nodes`, `gaps` and `edges`, then `{ first, last, nodes }` and `{ first, last,
gaps }` parts —, then `{ first, last, edges }` parts, halved until the store takes each; an item it
refuses alone is left out, with the gap `piece_not_stored`), with the gap `graph_not_stored` in `not_stored`: JSON `{ targets, development, lines, nodes, edges, gaps, by_depth }` (`lines`: how the lines were
found, in words; `by_depth`: the targets and users of each hop). A node is `{ id, type, name, package, depth,
in_development, boundary }`, a part of a Web Dynpro component named `<COMPONENT>|<NAME>`; an edge is
`{ target, user, package, include, line, line_in_element?, statement, element, found_by }`, one per line a user uses
a target on (a use not in code, in a table or a data element, has none of the last five and is no
gap). A gap is what the graph lacks, by its `code`:
`where_used_unserved` (the corpus's enhancements SAP serves no where-used list for, a class
enhancement: none is asked for; one gap names them),
`target_not_found`, `where_used_failed` (SAP refused the list), `usages_missing` (SAP counts more
usages than its list holds), `user_unresolved` (a usage SAP names no object for),
`package_lookup_failed` (a user's or the first target's package could not be looked up),
`lines_failed` (the line read was refused, for the usages it was refused for) and `line_absent` (a usage without a line, or a statement SAP gave
without one), the last two with the
`user` and the addresses of its `usages`; and the gaps of the corpus index or the development it was
given, as they state them.

#### development-overview

Give one scope. For a report, class or function module, give its `root` to read the
object and what it reaches; `depth` (with `root` only) bounds the hops as `corpus` takes it, and
absent the walk reads the full closure inside the development. For package documentation, give `packages` and optionally
`transports` to include modifications recorded in those requests. The script runs
`development` and passes its inventory to `corpus`. To document one transport, give
`transport` and the script passes it directly to `corpus`.

The script runs `call-graph` and `dependency-graph` on the corpus index. It returns the
URIs and counts from each run, including `development_uri` for a package scope, and
`runs_uri` for the record of inputs and the summaries answered: `call_overview_uri` and `dependency_overview_uri`
always, `call_graph_uri` and `dependency_graph_uri` where the store took the graph whole. Read the
corpus overview and the graphs' overviews; the facts are the same either way.
Use the `excerpt` run in `next` to collect evidence lines.

Its `data` is `{ objects }`, those of the corpus. Its `summary` opens with `unread`, what the runs did not
read, and has `facts`, what a reader needs first, taken from what the runs stored, with no read of SAP
more:

- for a `root`: `object` (type, name, package, description), `consists_of` (its units by kind, named,
  and its sources with their lines; `modifications`, below), the `superclass` and `interfaces` of a class, `entry_points`,
  `uses` (the objects its code names outside itself, by type, those in the development apart;
  `by_what_it_reaches` counts those of the other objects) and `enhanced_by` (the enhancements that hook
  into it, each once with the `uris` of its code; `{ known, not_known }` where SAP's list of them was not read for all its code, `not_known`
  saying why: an empty `known` is then no "none");
- `consists_of.modifications`: each standard object the development modifies, with its `blocks`
  counted, their `requests` and the `uri` that says which units hold them;
- for a `root` that was not read: `object`, `{ asked_for, unread }`, what was asked for and why it
  was not read;
- for `packages` or a `transport`: `of`, `consists_of` (its own enhancements too), `entry_points`,
  `uses_outside` and `enhanced_by`, counted by type and package (`not_known`: of how many objects such a
  list was not read, and why). A transport has no description there: no run reads it;
- `other_enhancements`, those of the other objects, counted;
- `not_known`: the names no search found, and how many calls have a target only a run knows.

What is counted names in `all` the URI that holds each one.

A run that fails does not take the others' results with it: the answer has the URIs of those
that finished, `failed` names each that did not with its arguments and its error, and `next` has
the step that runs it again. Where the first run fails there is nothing to answer, and the script
ends with its error. `gaps` says how many gaps each run states; they are in its resource.

#### impact-analysis

It answers what a change of one object can touch, and does not check what would break. Give `root` and optionally `depth` to run `corpus` on an object, then run `where-used` on
its index. Read first what the answer names first — the overview of the uses, or the uses of the one
object —, not the whole graph, and use `excerpt` on the index for evidence.

Its `data` is `{ uses }`, those of `where-used`. Its `summary` opens with `unread`, what the runs did not read,
and has `facts`, what a reader needs first: `change`, the object to change — with `modifications`, the
blocks the development has in it, their requests and where to read them; `{ asked_for, unread }` where it
was not read —; `direct_users`, those in the development each by name with its package and number of uses,
in `in_modifications` the standard objects that use it in lines the development modified, those outside by type and package,
one alone by its name; `users_further`, counted by hop; `users_of_the_rest_of_the_corpus`, those of the
other objects the corpus holds; `evidence`, what the list rests on; and `not_known`, in words: the uses in a literal alone, the calls
whose target only a run knows. What is
counted names in `all` the URI that holds each one.

For the direct users of given objects alone, run `where-used` with `targets` and `depth: 1`.

Every answer has its counts and `runs_uri`, and the reverse graph URI (`graph_uri`) where `where-used`
finished — its parts (`graph_parts`) where the store refused it whole; the facts are the same. It also returns the corpus URIs; where `where-used` fails, they stand without a
`graph_uri`, with `failed` and `gaps` as `development-overview` has them.

#### collect-facts

It collects the facts the code shows and writes no document: what the object is and uses, and a table
each of its inputs, database tables, messages, authorization checks, calls, outputs, events, conditions
and screens, every row with its include and line. Give one scope, as `development-overview`
takes it: `root` for a report, class, function group or function module, `packages` (with
`transports` optionally) for a development, or `transport` for the objects of one request. The script
runs `development-overview`, then `code-facts` on the corpus index it answered, and answers both.

With `root`, `depth` defaults to 0: the object with its includes, not the development around it. Give
`depth: 1` to read what the root calls as well, more for further hops: what a report puts out, reads
or checks inside the function modules, classes and programs it calls is found from 1 on. So one start
with `root` and `depth: 1` answers where a report shows a list or an ALV: the table `outputs` (see
`code-facts`), its URI in `resources`. `depth` applies with `root` only. `packages` and `transport` read as `development-overview` reads them.

Its `data` is `objects`, those of the corpus, and beside it the rows of each table, by its name. Its `summary`
opens with `unread`, what neither stage read, and has:

- `facts`, the overview `development-overview` answers — what it is, what it consists of, its entry
  points, what it uses, its enhancements and what is not known;
- `tables`, the code facts — `overview_uri` to read first, `facts_uri`, `gaps_uri` where something
  is missing, `rows` by table and `evidence`, how far they go;
- the URIs of the corpus and both graphs, `counts` and `gaps` by stage, and `runs_uri`, the record of
  its two runs.

The answer holds facts only. The purpose, the business rules and the wording of the specification
are yours: conclude them from the tables, and take the lines each claim rests on with `excerpt`.
The script creates nothing in SAP.

A stage that fails does not take the other's results with it: `failed` names it with its error, and
`next` has the step that runs it again. Where `development-overview` reads no corpus index,
`code-facts` is named in `failed` with the state `not run`. Where `development-overview` fails, the
script ends with its error.

#### composition: collect-facts, development-overview, code-facts

`collect-facts` passes its scope to `development-overview` as given, with `root` its `depth`
(0 when not given), then the corpus index
`development-overview` answered (`index_uri`) to `code-facts`.

#### composition: development-overview, development, corpus, call-graph, dependency-graph

The package branch passes the development inventory URI to the corpus. All scopes
pass the corpus index URI to both graphs.

#### composition: impact-analysis, corpus, where-used

`impact-analysis` passes its `root` to `corpus`, then the corpus index to `where-used` with its `depth`.

#### composition: corpus, dependency-graph

Run `corpus` on the scope first — `root` to start from one report or object and take in what it
reaches —, then `dependency-graph` with the `index_uri` it answered. The corpus index is all that
passes between them: the graph reads the objects' resources it lists and their units, so it covers
the whole walk.
The chain leaves in resources the corpus (each unit's full code, each object's outline and units, the
dynamic-call candidates, the index) and `<corpus> / dependency graph`. The candidates are the
dependencies the graph cannot see.

#### composition: corpus, call-graph

Run `corpus` on the scope first — `root` to start from one report or object and take in what it
reaches —, then `call-graph` with the `index_uri` it answered. The corpus index is all that passes
between them: the graph reads the units its objects' resources list, so it covers the whole walk. The chain leaves in
resources the corpus (each unit's full code, each object's outline and units, the dynamic-call candidates,
the index) and `<corpus> / call graph`. The candidates are the calls the graph cannot follow.

#### composition: corpus, dependency-graph, call-graph, excerpt

Documenting a development: run `corpus` with `root` (from its report or main object) or with
`transport` (its request), then `dependency-graph` and `call-graph` on the `index_uri` it answered,
and `excerpt` on the same index for the evidence — the lines each point of the documentation rests
on, with their includes and lines. The index is all that passes between them; the graphs and the
excerpts read only the corpus's resources, so the three take the corpus index alone and go together in one
`RunScripts` call (`HandlerScript` `run` on compact). The chain leaves in resources the corpus, the two graphs
and `<corpus> / excerpts`.

#### composition: development, corpus, where-used

A development analysed whole: run `development` (its root or packages), then `corpus` with the
`development_uri` it answered — its own code, its modifications and enhancements —, and `where-used`
with the same `development` and the corpus's `index_uri` for what uses it. The requests its marks
name are checked once, by `development`; the corpus and `where-used` reuse that.

#### composition: corpus, where-used, excerpt

The impact of a development: run `corpus` (`transport`, `root` or `objects`) on it, then `where-used`
with the `index_uri` it answered — the reverse dependency graph of its objects —, and `excerpt` on
the same index for the lines of the development that the users depend on: both take the corpus
index alone and go together in one `RunScripts` call (`HandlerScript` `run` on compact). The chain leaves in
resources the corpus, `<corpus> / reverse dependency graph` and `<corpus> / excerpts`; the uses in
the reverse graph name their own includes and lines.

### development

Scripts, each in a core and a compact version: `create-check-variant` and
`activate-inactive-parts`. They write, so a server that serves no write (`--set ro`) does not list
them. `mcp-abap://library/development` carries the text below.

Scripts that change ABAP objects: create, write, check, activate and test, each step through the
tools of this server, stopping at the first failed step.

#### create-check-variant

Answers: a new ATC check variant of your own, active and ready for an ATC run to name.

It creates a new variant and changes no existing one: a name in use is refused before anything else
is read. Every check and every value is compared with the system's own checks (`GetATCChecks`,
compact `HandlerTest` `atc_checks`) before anything is written; then the variant is created, given
its checks, activated and read back. **It writes only with `write: true`**: without it the answer
is the plan, `written: false`. Where a step fails after the create, the error names the step and
the variant that stays inactive. On premise only.

- **`name`**, **`package`**, **`description`**: of the new variant; **`transport`** where the package
  needs a request.
- **`checks`**: each `{ check, parameters?: [{ name, value }] }`; a parameter not given keeps its
  default. Or **`copy_from`**, the variant whose checks it gets, anybody's: it is only read.
- **`write`** (optional): `true` creates it.
- Example: `{ name: 'ZMY_CHECKS', package: '$TMP', description: 'WHERE conditions', checks: [{ check: 'CI_ANALYZE_WHERE' }] }`.

**What a copy leaves out** is listed in `not_taken`, each `{ check?, parameters?, why }`. Of a
variant kept in the repository the values that differ from the defaults are copied, but for ranges.
Of a classic one (Code Inspector, transaction `SCI`) **the checks alone are taken, their parameters'
values are not**: the defaults apply, and `not_taken` names every such parameter. Set the values you
need in `checks`.

It returns `{ written, version?, missing?, not_taken?, name, package, description, transport?,
copied_from?, checks, routes, note? }`: `checks` with the values set, `missing` the checks SAP does
not list after the write.

#### activate-inactive-parts

Answers: one object activated with every inactive part of it, and what stays inactive.

It reads SAP's list of inactive objects, takes the object's rows — a class's methods and local
includes, a function group's modules and includes, the text elements of either, a program's own —
and sends them in one activation. Nothing in the list: nothing is sent, and `note` says so. SAP's
refusal is the answer, not an error: `refused` with its words and `messages`.

- **`type`**: the object's ADT type code, or its main type; **`name`**: its name.
- Example: `{ type: 'CLAS', name: 'ZCL_MINE' }`.

It returns `{ still_inactive?, activated, refused?, messages?, routes, note? }`, each part `{ type, name, parent? }`.
Run it before an ATC run: ATC checks the active version.

### workaround

Scripts, each in a core and a compact version: `read-class-enhancement`, the worked example of
the helper-class workaround, taken where ADT does not read the includes (`mcp-abap://guide/workaround/helper-class` names it where the library
serves it); `read-version-history`, the executable form of the version-history workaround
(`mcp-abap://guide/workaround/version-history` names it where the library serves it);
`read-application-logs` and `background-jobs` (named by `workaround/logs`), `read-documentation` and
`read-sapscript-texts` (`workaround/texts`), `read-field-catalog` (`workaround/field-catalog`) and
`read-transport-keys` (`workaround/transport-keys`), each named by its workaround where the library
serves it; `screens`, which reads the screens of programs and writes one; `adobe-form`, which reads and writes one Adobe form of either kind; `read-modifications`, SAP's log of modifications; `read-enhancements`, the implementations of BAdIs and customer exits; `search-exit-callers-in-source`, a customer exit's callers from its program's source (a heavy operation, run on the user's word); `read-program-enhancements`, every enhancement of a program from SAP's tables; `read-program-includes`, every include of a program from SAP's program index; `read-callers`, who calls function modules and customer exits and where messages are sent, from SAP's cross-reference index; `read-atc-setup`, the system-wide ATC setup; `atc-variant-usage`, where a check variant is used; and, on ABAP Cloud alone, `abapgit-branch-info`. The others are listed on premise on either set, `ro` included: the class tools are optional
(`[CreateClass]` …, compact `[HandlerWrite create]` …), a script that reads table rows uses the SQL read
where it is served (`[GetSqlQuery]`, compact `[HandlerGetData]`), one that needs a function module
calls it over RFC where the operator allows it (`@rfc [MODULE]`), and a helper class is created only
where the server was started with `--allow-workaround`
([Temporary objects](SCRIPT_RUNS.md#temporary-objects)). Without a way, a script names what it
lacks and creates nothing. ABAP Cloud lists none of these.
`mcp-abap://library/workaround` carries the text below.

Scripts that read what ADT does not serve. Each takes the existing ways first: the SQL read where
the server serves it (`--enable-data-tools`), and, where a function module is all it takes, a call of
it over the run's RFC destination where the operator's allow list holds it (`mcp.rfc` tells; the
module is named under each script). Where those do not reach, it creates a temporary class
implementing `if_oo_adt_classrun`, runs it, takes its result from the console output, and deletes it
at the end, also when a step failed — an error then says whether the class was deleted, and names
it when it was not. The class is created only where the server was started with
`--allow-workaround`, in the package and under the name the server gives
(`mcp.temporaryObjects`); the server refuses any other, and deletes in the run's cleanup a class a
stopped run left. Without the permission, and without another way, a script says what it lacks —
the parameter or the module — and creates nothing. ABAP Cloud has no local package, so there is no
temporary class there, and these scripts are not listed there.

Most answer `{ summary, data }` ([What a script answers](#what-a-script-answers)): `summary` opens with
`unread`, only where something was not read — each entry says what and why, and some say how to have
it read — and holds the facts of the run and the count of the units; `data` holds the units
themselves. The run places a `data` above the server's threshold in session resources, never the
script. For `read-callers`, `read-enhancements`, `read-program-enhancements` and
`search-exit-callers-in-source` the result their sections describe is both together: `data` holds
its lists, `summary` the rest, with the length of each list under its name and what is incomplete first.

`incomplete` is there only where an SQL read served fewer rows than SAP counts, one line for each
such read: the result is then not all there is, and an object asked for is never said not to exist
because of it. Where the helper class could not be deleted, what was read is answered all the same,
with `deleted: false`, the reason in `delete_failed` and the name in `class_name`: the class is still
there.

Each script's args, with their types, and what it returns are in its block below and in its
`ListResources` description, one line from its header.

#### read-class-enhancement

Answers: the code of a class enhancement (an enhancement implementation of a class: its pre-,
post- and overwrite methods, its added attributes and methods), by its name or by the class it
enhances. Use it when an analysis needs that code; `development` and `corpus` list such an
enhancement as a gap `enhancement_unread`.

The code lies in includes named after the enhancement, padded with `=` to 30 characters: `E`
(declarations and hooks), `EIMP` (method bodies, where there are any) and one `EMnnn` per method it
adds. `E` and `EIMP` name each `EMnnn` in an `INCLUDE` statement, and the script reads those named:
their numbers may have gaps (measured on premise, 2026-12-31). The routes, in order:

1. **`adt`**: ADT refuses a read by a name of this length but serves each include's version history;
   the active source is its version 0 (`GetObjectVersions` and `GetObjectVersionSource`, compact
   `HandlerRead` `versions` and `version_source`). No class is created.
2. **`rfc`**: where ADT could not give them and the run's RFC destination allows `RPY_PROGRAM_READ`,
   the same includes with that module. Any failure of it but `NOT_FOUND` is an error.
3. **`temporary-class`**: else a temporary class (the server's prefix, `RCE_` and 8 hex digits)
   implementing `if_oo_adt_classrun`, whose `main` finds the includes in `TRDIR`, reads each with
   `READ REPORT` and writes its lines out; it runs as your user and is deleted at the end, also when
   a step failed — an error then says whether it was deleted, and names it when it was not.

- **`enhancement`**: the enhancement implementation's name; all its includes are read.
- **`class`**: instead, the enhanced class. Its active class enhancements are those its where-used
  list names (`GetWhereUsed`, compact `HandlerSearch` `where_used`) and whose includes say they
  enhance it; another class's enhancement that only uses the class is left out. An enhancement whose
  includes name no class, as one that only adds methods, is decided by `ENHOBJ` with the SQL read;
  where that is not served it is read and named in `unread` as open. With the temporary class the
  enhancements are the rows of `ENHOBJ` with `ENHHEADER`, tool `CLASENH`, by the SQL read or inside
  the class.
- Example: `{ enhancement: 'ZMY_CLASS_ENHANCEMENT' }`, or `{ class: 'ZCL_MY_CLASS' }`.

`data` lists the includes in name order, each `{ enhancement, include, lines }` or
`{ enhancement, include, missing }`. `summary`: `{ unread?, incomplete?, absent?, class?, found_by?,
enhancements, note?, routes, class_name?, deleted?, delete_failed?, includes }`; `absent` names an
enhancement with no include; with `class`, `found_by` says what found the enhancements
(`where-used`, `sql`, `class`), and `note` says when the class has none. An enhancement given by name
with no include is an error.

#### read-version-history

Answers: the version history ADT does not serve — a package, a view, a table, a message class,
an enhancement implementation, a data element or a domain where the version tools list none — as the version directory lists it, and,
for a program include or an enhancement implementation, one version's code, and for a data element
or a domain, one version's definition as text. Use it when the version tools refuse the object type
or list versions whose content SAP refuses (a data element's or a domain's).

The version directory (`VRSD`) is read with the SQL read where it is served, and one version of a
program include, a data element or a domain over RFC with `SVRS_GET_VERSION_REPS_40`,
`SVRS_GET_VERSION_DTED_40` or `SVRS_GET_VERSION_DOMD_40` where allowed: then no class is created
(route `sql` or `sql+rfc`). The table holds the stored versions alone: the active version (0), a
version being changed and versions kept in old source objects are not in it, and the answer says so
first, in `unread`, with the tool that lists the active one. The numbers are those SAP lists. Everything else runs inside a temporary class
(the server's prefix, `RVH_` and 8 hex digits) implementing `if_oo_adt_classrun`: it creates
the class, activates it, runs it, takes the result from its console output, and deletes the class
at the end, also when a step failed — an error then says whether the class was deleted, and names
it when it was not. The class runs as your user. Its `main`:

- lists the versions with `SVRS_GET_VERSION_DIRECTORY_46` (0 the active one);
- reads one version of a program include (`REPS`) with `SVRS_GET_REPS_FROM_OBJECT`;
- reads one version of an enhancement implementation (`ENHO`), the active one or an older one, the
  way SAP's own version compare does: `CL_ENH_FACTORY=>GET_ENHANCEMENT` with that `versno`, then
  `GET_DATA`. A class enhancement gives its `E` include (declarations and hooks), built from that
  version's data by `CL_ENH_TOOL_CLASS=>GET_ENHINCINX_AND_EINCLUDE`, which writes nothing; its
  `EIMP` include (method bodies); and a summary of what it adds. A hook implementation gives each
  implementation's spot, position and source. A BAdI implementation gives its spot and each
  implementation: BAdI definition, implementing class, `active` and `is_default`, filter values. An
  interface enhancement gives its added attributes, methods with their parameters, and events. A
  function group enhancement gives each function module with the parameters it adds, by kind
  (`importing`, `exporting`, `changing`, `tables`). A Web Dynpro enhancement gives its controllers
  with their new code (`code_body`, line by line) and its views. These rows are read field by field
  (RTTI): every component that is set, a table as its row count (`<name>_count`). Any other tool (a
  Web Dynpro configuration enhancement) is named, with a plain statement that the script does not
  read its content yet;
- reads one version of a data element (`DTED`) with `SVRS_GET_VERSION_DTED_40` and of a domain
  (`DOMD`) with `SVRS_GET_VERSION_DOMD_40` — version `0` the active one, read from the dictionary —
  and writes each row of the tables they fill (`DD04V`, `DD04TV`; `DD01V`, `DD01TV`, `DD07V`,
  `DD07TV`) field by field. Neither writes anything.

- **`name`**: the object's name as the version directory keeps it; an enhancement implementation by
  its own name.
- **`type`**: the version object type: `DTED` data element, `DOMD` domain, `DEVC` package, `VIED`
  view, `TABD` table, `MSAD` message class, `MESS` message, `ENHO` enhancement implementation,
  `REPS` program or include source. `DTEL`, `DOMA`, `VIEW`, `TABL` and `MSAG` are taken for theirs.
- **`version`** (optional): read that version too (`0` or `'active'`: the active one): its code for
  `REPS` and `ENHO`, its definition for `DTED` and `DOMD`; refused for any other type.
- Example: `{ name: 'ZMY_CLASS_ENHANCEMENT', type: 'ENHO', version: 1 }`, or
  `{ name: 'ZMY_DOMAIN', type: 'DOMA', version: 'active' }`.

`data` is `{ versions, code?, enhancement?, definition? }`; `summary` `{ unread?, name, type, note?,
routes, class_name?, deleted?, delete_failed?, versions }` (`versions` their count; `routes` `sql`,
`sql` and `rfc`, or `temporary-class`):

- `versions`: each version's number, request, author, date and time. Where the version directory lists
  none, it is an empty list and a `note` that says so, not an error; a `version` asked for is read also
  then, and answered with its content or why it is missing.
- `code`: a program include's lines, a class enhancement's `E` and `EIMP` includes
  (`{ include, version, lines }`, or `missing` with the reason), or a hook implementation's
  implementations (`{ hook, spot, position, version, lines }`).
- `enhancement`: the enhancement's tool; for a class enhancement, its summary (`class`,
  `attributes`, `pre_methods`, `post_methods`, `overwrite_methods`, `new_methods`, and the counts of
  `types`, `events` and `interfaces`); for a hook implementation, the object it enhances and its
  program; for a BAdI implementation `spot` and `implementations` (each with `filter_values`); for
  an interface enhancement `interface`, `attributes`, `methods` (each with `parameters`), `events`;
  for a function group enhancement `function_group` and `functions` (each with its parameters by
  kind); for a Web Dynpro enhancement `component`, `controllers` (each with `code`) and `views`;
  `missing` with SAP's words when the version cannot be read.
- `definition`: a data element's or a domain's version as lines of text (`{ version, lines }`). A
  data element: its domain, type, length, decimals and output length, the flags that are set
  (conversion exit, value table, parameter ID, search help, change document, original language),
  who changed it last, then its texts per language (description and the short, medium, long and
  heading labels, each with its length). A domain: its type, length, decimals and output length,
  conversion exit, value table and other set flags, who changed it last, its description per
  language, then its fixed values (a value or an interval, each with its texts per language).
  `{ version, missing }` says why there is none: SAP keeps no such version (`no such version`), the
  object has no active form (`no active version`, a deleted object), or SAP stored the version
  empty.

#### read-documentation

Answers: object documentation and message long texts — SE61 documents such as a data element's, a
function module's or a class's documentation, and a message's long text — which ADT does not serve. Each
document's newest active version, line by line in SAP's ITF.

With the SQL read served (the data tools on), it reads the document tables (`DOKHL` for the versions
and their state, `DOKTL` for the lines; both reads side by side) and creates nothing. Without it, it
calls `DOCU_GET` for each document inside a temporary class (the server's prefix, `RDO_` and 8 hex digits
by default), runs it and deletes it at the end, also when a step failed. Either way the version is
the newest active one (state `A` or `O`), as `DOCU_GET` picks it; a document with no active version
is answered `missing`. Only the language asked is read: `missing` says `no document in language …`,
and the document may exist in another.

- **`documents`** (optional): each `{ id, object, language?, type? }` — `id` the document class (`DE`
  data element, `FU` function module, `CL` class, `NA` message long text, …), `object` its name as
  SE61 keeps it, `language` a one-letter SAP language key where it differs from the top-level one, `type` `E` or `T`. Without a `type` the
  route decides: the SQL read takes the newest active version of either type (`E` before `T` in the
  same version), the helper class reads `E`, as `DOCU_GET` does by default — a document with a `T`
  version only is found by SQL alone, so name the type where it matters.
- **`messages`** (optional): message long texts, each `{ class, number, language? }`; read as the
  document `NA` `<class><number>`.
- **`language`** (required): the one-letter SAP language key the documents and messages are read in;
  one that names its own `language` is read in that one. There is no default: a run without it is
  refused before it starts.
- Example: `{ language: 'E', documents: [{ id: 'DE', object: 'ZMY_DATA_ELEMENT' }], messages: [{ class: 'ZMY_MESSAGES', number: 1 }] }`.

`summary` is `{ unread?, incomplete?, routes, class_name?, deleted?, delete_failed?, documents }`
(`documents` their count), `data` the documents: each
as asked, in order, one asked for twice once —
`{ id, object, language, type, version, state?, lines }`, each line its paragraph format (two
characters) and its text, or `{ id, object, language, missing }` with the reason. A document
whose lines may not all be there says so in its own `incomplete`; so does one whose newest active
version could not be established, as where its lines came without their header (it has no `state`
then). `routes` is `sql` or `temporary-class`.

#### background-jobs

Answers: background jobs (SM37), which ADT does not serve: lists them and reads their logs and,
over RFC, also reads, starts, stops, copies and deletes them. `action` names what is done.

**`list`, `log` and `status`** go by the routes in this order, each only for what the ones before
it did not give; a route refused for one job leaves the others read:

1. **`sql`**, the SQL read (`--enable-data-tools`): the jobs from the job table `TBTCO` (by
   `name`, a `*` pattern, start dates, user and status, or as named in `jobs`), then each job's log
   from the job log table `TBTCO` names (`JOBLOG` `DB<n>`: `TBTCJOBLOG<n>`), by job name and
   count, in line order, the reads spread over the run's parallel calls. Each text is built from
   `T100` as `BP_JOBLOG_READ` builds it (`&1` to `&4` by number, each other `&` the next
   variable), in `language` (default `E`: a script cannot know the logon language). A stored line
   that names no message is answered as `BP_JOBLOG_READ` answers it, no message and no text, with
   `blank` saying so; a line whose text cannot be built keeps its `variables` and says why in
   `unread`. A log `TBTCO` marks trivial (`TRIV`), or a job `TBTCO` names no log for, has no
   stored line (`log: []`, `empty`). `status` reads each job's `STATUS` from `TBTCO`.
2. **`rfc-table`**, where the server serves no SQL read at all — the SQL read tool is not among
   the run's tools, or the release has no data preview (`/sap/bc/adt/datapreview/freestyle`
   answers 404, as on SAP 7.40) — and the run's RFC destination allows `RFC_READ_TABLE`: the same
   tables, one per call, the rows joined by the script. The module's limits are kept: a row holds
   at most 512 characters (where the module refuses a row as wider, `DATA_BUFFER_EXCEEDED`, the
   fields are read in parts, each the row's key and one field, and joined on the key; a row a part
   lacks, the table changed between the parts, is left out and named in `unread`), a
   condition line at most 72 (the condition goes in lines, a literal whole on one). A read the
   server serves and refuses — a table outside the operator's table lists, SAP's authority — does
   not fall to `RFC_READ_TABLE`: the operator's lists keep their say.
3. **`rfc`**, the XBP interface (`BAPI_XBP_*`, as the external user `MCP-ABAP-ADT`) where the
   run's RFC destination allows the module: the jobs by `BAPI_XBP_JOB_SELECT` where the SQL read
   is refused (its `JOB_HEAD`, `BAPIXMJOB`, holds the same header fields, the client
   `AUTHCKMAN` among them); and by `BAPI_XBP_JOB_JOBLOG_READ` each log the tables did not give —
   a log kept in TemSe (any other `JOBLOG`), a log whose table the SQL read refused, every log
   where the jobs came over RFC —, its texts as SAP built them in the logon language. A log asked
   for by name and count is read this way even where neither route gives the jobs; their status,
   start, end, user and client are then named in `unread`. `status` takes
   `BAPI_XBP_JOB_STATUS_GET` where `TBTCO` is refused (`rfc-read`).

Where no route gives the jobs, the script says what it needs and reads nothing.

**The other actions** go over RFC alone, with the XBP module each needs on the allow list:

| `action` | Module | Writes |
| --- | --- | --- |
| `read` | `BAPI_XBP_JOB_READ`: the header and the steps | no |
| `spool` | `BAPI_XBP_JOB_SPOOLLIST_READ_20`: the plain list of one step | no |
| `create` | `BAPI_XBP_JOB_OPEN`, `BAPI_XBP_JOB_ADD_ABAP_STEP`, `BAPI_XBP_JOB_CLOSE`: a scheduled job of one ABAP step | yes |
| `start` | `BAPI_XBP_JOB_START_IMMEDIATELY` or `BAPI_XBP_JOB_START_ASAP` (`when`) | yes |
| `abort` | `BAPI_XBP_JOB_ABORT` | yes |
| `deschedule` | `BAPI_XBP_DESCHEDULE_JOB` | yes |
| `delete` | `BAPI_XBP_JOB_DELETE` | yes |
| `copy` | `BAPI_XBP_JOB_COPY` | yes |

Job control is not a development object, so the server's set (`ro` or `rw`) does not bound it:
a writing action runs wherever its modules are on the allow list. Where `create` cannot add the
step or close the job, the job it opened is deleted again (`BAPI_XBP_JOB_DELETE`, where allowed),
and the error says so.

**The XMI logon.** A system without the default XBP logon answers `XM/028` ("Not logged on in
interface XBP"). With both `BAPI_XMI_LOGON` and `BAPI_XMI_LOGOFF` on the allow list the run logs
on to XBP 3.0 once (`BAPI_XMI_LOGON`: `EXTCOMPANY` and `EXTPRODUCT` `MCP-ABAP-ADT`, `INTERFACE`
`XBP`, `VERSION` `3.0`), repeats the call, and logs off at its end, also after a failed step
(`BAPI_XMI_LOGOFF`: `INTERFACE` `XBP`); `logon` in the summary says so. Both modules write (an
XMI logon is recorded), so `--init-conf` lists them `(w)`, commented. Without both, `list`, `log`
and `status` name first in `unread` that reading jobs over XBP needs the XMI logon and the two
modules to allow — the jobs a table route gives are still answered — and `read`, `spool` and the
writing actions fail with SAP's message and those words. A call SAP refuses otherwise fails a
writing action, `read` and `spool` with SAP's message; for `log` the job's `log_unread` holds it,
for `status` the job is `absent` with it.

- **`action`** (required): `list`, `log`, `read`, `status`, `spool`; `create`, `start`, `abort`,
  `deschedule`, `delete`, `copy`.
- **`jobs`** (`list`, `log`, `status`): each `{ name, count }`, as SM37 shows them.
- **The allow list** (`rfc.allow`, listed by `--init-conf` under the script): `RFC_READ_TABLE`
  (optional, the `rfc-table` route), the XBP read modules, the writing ones `(w)`, and
  `BAPI_XMI_LOGON` / `BAPI_XMI_LOGOFF` `(w)`.
- **`name`**: for `list` and `log` a job name or a pattern with `*` (a `_` or a `%` in it is
  itself; give `jobs` or `name`); for an action on one job its name, with **`count`** (8 digits);
  for `create` the new job's name.
- **`from`**, **`to`**, **`user`**, **`status`** (`list`, `log`): the start dates (`YYYY-MM-DD`),
  the user who scheduled the job, the status letters to keep (`P` scheduled, `S` released, `Y`
  ready, `R` active, `F` finished, `A` cancelled).
- **`step`** (`spool`, required; `copy`: the one step copied), **`first_page`**, **`last_page`**
  (`spool`).
- **`language`** (`log`): the language of the texts built from `T100` for a log read from its
  table, one letter (default `E`).
- **`program`** (`create`, required), **`variant`**, **`user`** (the step's user),
  **`language`** (the step's), **`job_class`** (`A`, `B`, `C`), **`target_server`** (`create`,
  `start`).
- **`when`** (`start`, required): `immediately` (refused where no work process is free) or `asap`.
- **`target_name`** (`copy`): the copy's name.
- Examples: `{ action: 'log', name: 'Z_NIGHTLY*', from: '2026-12-01', status: 'A' }`;
  `{ action: 'start', name: 'Z_NIGHTLY', count: '12345678', when: 'asap' }`.

It returns `{ summary, data }` and writes no resource of its own: the run's answer handler
places `data` by size. `summary` holds `unread?` first — each `{ what, jobs?, why, how? }`: what
was not read, the jobs it concerns (`NAME COUNT`), why, and how to get it (the option or the allow
list entry that opens a route) —, then `action`; for `list`, `log` and `status` `jobs` (how many
are in `data`), `statuses` (how many in each), `absent` (each job asked for by name and count that
was not found, `{ name, count, why }`), for `log` `lines` and `language`; for the other actions
`job` and `steps` (`read`), `step` and `lines` (`spool`), `done`, `step` (`create`) or `copy`
(`copy`, the new job's `{ name, count }`); `routes`, the routes that gave something, and `by_route`, each `{ route, gave, jobs? }` (`sql`, `rfc`,
`rfc-read` for `read`, `status` and `spool`, `rfc-write` for the writing actions); `logon?`.
`data`: for `list` and `log` each job `{ name, count, status, started?, ended?, user, client, log?,
empty?, log_unread? }` (each log line `{ time, type, message, text }`, the message as
`ID/number`); for `status` each `{ name, count, status }`; for `read` one `{ name, count, header,
steps }`, their empty fields left out; for `spool` one `{ name, count, step, lines }`; for a writing
action none.

#### read-application-logs

Answers: application logs (SLG1), which ADT does not serve — their messages are stored compressed.

The headers come from the log table `BALHDR` — with the SQL read where it is served (no class is
created when no log matches), else selected by the helper class itself. All their messages are read
with one call of `BAPI_APPLICATIONLOG_GETDETAIL` for the whole list — over RFC where allowed (route
`sql+rfc`, no class; a message the BAPI answers without text keeps its `variables`), else inside a temporary class
(the server's prefix, `RAL_` and 8 hex digits), deleted at the end, also when a step failed. A
message whose text the BAPI leaves empty is built from its class, number and variables.

- **`lognumbers`** (optional): the log numbers (leading zeros may be left out).
- **`object`** (optional): the log object. Give `lognumbers` or `object`.
- **`subobject`**, **`external_id`** (optional): the subobject and the external number, each a value
  or a pattern with `*` (a `_` or a `%` in it is itself).
- **`from`**, **`to`** (optional): the log dates, `YYYY-MM-DD`.
- **`user`** (optional): the user who wrote the log.
- **`language`** (optional): the one-letter SAP language key of the message texts.
- Example: `{ object: 'ZMY_OBJECT', from: '2026-12-14' }`.

`summary` is `{ unread?, incomplete?, detail_refused?, routes, class_name?, deleted?, delete_failed?,
logs }` (`logs` their count), `data` the logs: each `{ number, object, subobject,
external_id, time, user, transaction, program, message_count }` with its `messages` in order, each
`{ type, message, text }`, and `unread` when fewer came than its header counts; a log asked for in
`lognumbers` that is not there is `{ number, missing }`. A refusal of the BAPI is in `detail_refused`,
beside the logs that came.

#### read-field-catalog

Answers: what the resolved field list of a table, a structure or a database view does not state —
each field's position, offset, domain, check table, internal type and lengths, conversion exit,
labels and fixed values — added to that list.

Each object is read by the routes in order, each only for what the ones before it leave open, and
a route refused for one object or one kind of fact leaves the rest read:

1. **ADT** (`adt`): the field list by `GetDdicFields` (compact: `HandlerRead` part `fields`, which serves
   tables, structures and views alike), one read per object side by side;
2. **SQL** (`--enable-data-tools`): `DD03L` joined with `DD04L`, `DD04T` and `DD03T` in one read for
   every object (positions, domains, check tables, internal types and lengths, references, output
   lengths, conversion exits, lowercase flags, labels; a substructure's components, named
   `PARENT-COMPONENT` with their `level`), and `DD07L` with `DD07T` in one more for the fixed values.
   Without `language` the labels are in the logon language, which this read finds by matching the
   field list's texts in `DD04T`;
3. **RFC**: for what is still open — the offsets always, which no table holds —
   `DDIF_FIELDINFO_GET` (`ALL_TYPES = 'X'`, `DO_NOT_WRITE = 'X'`: it writes nothing) where the run's
   RFC destination allows it (`rfc.allow`), one call per object, and one per field for fixed values
   the SQL read did not give;
4. **a temporary class** (`--allow-workaround`): the same module in one class, for the offsets only
   with `offsets: true`, and for an object whose catalog, labels or fixed values the SQL read did not
   give (the server's prefix, `RFD_` and 8 hex digits), deleted at the end, also
   when a step failed.

`ALL_TYPES = 'X'` is what lets the module read a structure with a substructure: without it SAP
raises `NOT_FOUND` for the active structure `FAGL_FC_DOCUMENTS` (measured on premise, 2026-12-23).
An object is said missing only when `DDIF_FIELDINFO_GET` (with `ALL_TYPES`) raises `NOT_FOUND` for
it and the field list found nothing — nor `DD03L`, where the SQL read is served; without the
module's `NOT_FOUND` it is said not read, with the evidence the run has. Like every script that
declares routes, it is listed only where one of them runs (the SQL read, the RFC module or a
temporary class): with the field list alone it would do no more than `GetDdicFields`.

- **`objects`**: the tables, structures or database views.
- **`language`** (optional): the one-letter SAP language key of the labels and fixed value texts.
- **`offsets`** (optional): `true` reads the offsets also where only a temporary class gives them;
  without it they are read over RFC, else said unread.
- Example: `{ objects: ['ZMY_TABLE', 'ZMY_STRUCTURE'] }`.

It returns `{ summary, data }` ([A large answer](SCRIPT_RUNS.md#a-large-answer)). `summary` opens with
`unread` where something was not read — each `{ object, what, why, how? }`, `how` the argument, option or
configuration that opens a route —, then `routes`, those of all the objects, and `objects`, each `{ name, kind?, description?, fields,
routes }`, `{ name, missing }` or `{ name, not_read }`, and `class_name`, `deleted`, `delete_failed?` where a helper class
was created. `data` holds, per object found, `{ name, object_type?, description?, fields, includes? }`,
a field with the list's facts (`key`, `data_element`, `type`, `length`, `decimals`, `text`) and the
catalog's (`level`, `position`, `offset`, `domain`, `check_table`, `internal_type`,
`internal_length`, `output_length`, `reference`, `conversion_exit`, `lowercase`, `labels` short,
medium, long and heading, `fixed_values` each `{ low, high?, text? }`).

#### read-transport-keys

Answers: the table keys of transport requests (`E071K`) — which entries of a table, a view or a
customizing object a request carries — which ADT does not serve: the transport tools name such an entry,
never its keys. A request is read with its tasks.

With the SQL read served it reads the request tables (`E070`, `E071K`; both reads side by side) and
creates nothing. Without it, the same two SELECTs run inside a temporary class
(the server's prefix, `RTK_` and 8 hex digits), deleted at the end, also when a step failed.

- **`requests`**: the transport requests or tasks.
- Example: `{ requests: ['<request>'] }`.

`summary` is `{ unread?, incomplete?, routes, class_name?, deleted?, delete_failed?, requests }`
(`requests` their count), `data` the requests: each as
asked, `{ request, keys, incomplete? }` (`incomplete`: not all of its keys may be
there, or the request itself was not among the rows read),
each key `{ task?, pgmid, object, name, master_type, master_name, view?, function?, language?, key }`
(`task` names the task it sits in, `key` is the table key, `*` a generic one), or
`{ request, missing }` where it is not in the system.

#### read-sapscript-texts

Answers: SAPscript texts — standard texts (SO10) and the long texts of documents and master data —
which ADT does not serve: their lines are stored compressed.

Each text goes by the routes in this order, each only for what the ones before it did not give; a
route refused for one text leaves the others read:

1. **The headers** — the texts a `*` pattern or a missing language names, and each text's title,
   creation and last change — from the text header table `STXH`: by the SQL read where it is
   served (`--enable-data-tools`; route `sql`), one read for every text; where the server serves
   no SQL read at all (the SQL read tool is not among the run's tools, or the release has no data
   preview, as on SAP 7.40), by `RFC_READ_TABLE` where the run's RFC destination allows it (route
   `rfc-table`), with the module's limits kept as in [background-jobs](#background-jobs) (a row of
   at most 512 characters, the fields in parts joined on the key where it refuses one; condition
   lines of at most 72: a key whose condition is longer is left out of that read, the others
   read). A read the server serves and refuses does not fall to `RFC_READ_TABLE`. Where no table
   read gives a key's headers, the temporary class (step 3) selects `STXH` for it. A text `STXH`
   counts no line of is answered with none, no route asked.
2. **The lines** by `RFC_READ_TEXT`, one call for every text, wherever the RFC destination allows
   it (route `rfc`), before any temporary class. The module answers lines only (`TEXT_LINES`:
   object, name, ID, language, counter, paragraph format, line): the header comes from step 1.
3. **The temporary class** (route `temporary-class`, only with `--allow-workaround`), in
   the server's prefix, `RST_` and 8 hex digits, deleted at the end, also when a step failed: it
   selects `STXH` for the keys no table read gave the headers of (reading their lines with
   `READ_TEXT` in the same class where `RFC_READ_TEXT` is not allowed), and reads with `READ_TEXT`
   the lines of each text `RFC_READ_TEXT` answered no line of, or of every text where it is not
   allowed. After a class that failed no other is created. A text the class ran and wrote nothing
   of is named in `unread` as a defect of the class. Where the system has no
   `IF_OO_ADT_CLASSRUN` (read in `SEOCLASS`; on SAP 7.40, say), the route is not served: no class is
   created, and `unread` names it first with why. Where its ADT answers the class creation
   `ExceptionContentHandlerNotFound` (the server's class creation sent a content type that release
   does not accept), no other class is created, and `unread` names first the server's class tools
   at fault, `how` a fix of those tools. Any other failure of the class, its run included, is the
   class's: the texts it was to read carry its words.

Where no route gives the headers, a text named by its whole key is read by its lines alone, its
title, creation and change named in `unread`; a pattern is named in `unread`. Where no route reads
anything, the script says what it needs and reads nothing. `--init-conf` lists `RFC_READ_TABLE`
and `RFC_READ_TEXT` (optional) under the script.

- **`texts`**: each `{ object, name, id, language? }` — the text object (`TEXT` for a standard
  text), the text name (a `*` pattern finds every matching one; a `_` or a `%` in it is itself), the text ID (`ST` for a standard
  text) and a one-letter SAP language key (absent: every language).
- Example: `{ texts: [{ object: 'TEXT', name: 'ZMY_TEXT*', id: 'ST', language: 'E' }] }`.

It returns `{ summary, data }`. `summary`: `unread` first, only where something was not read —
each `{ what, texts?, why, how }` (`how` the option, the allow list entry or the change that opens a route) —;
then `texts` and `lines` (the counts in `data`), `absent` (each text asked for by its whole key that
a header read, or `READ_TEXT`, found missing, with why), `routes`, the routes that gave something, `by_route` (each `{ route, gave, texts }`) and, where a class was created,
`class_name`, `deleted` and `delete_failed?`. `data`: each text found `{ object, name, id, language,
title?, style?, form?, created_on?, created_by?, changed_on?, changed_by?, pages?, windows?, lines }`,
sorted by its key, its header (title, style, form, creation and change) `STXH`'s on every route, each
line its paragraph format (two characters) and its text; for a form (object `FORM`), `pages` (each
`{ name, next?, description?, windows }`, `windows` those the page places, each `{ window, index?,
left, top, width, height }`) and `windows` (each `{ name, type?, paragraph?, description? }`, the
window `MAIN` of type `MAIN`), read from its control commands (`/: PAGE`, `/: WINDOW`), a definition
given in several commands one entry, the lines kept as they are; a text whose lines were not read carries
`lines_unread` instead. The script writes no resource of its own: the run's answer handler places
`data` by size.

#### screens

Answers: the screens (dynpros) of programs, which ADT does not serve: `action: 'read'` reads them,
`action: 'write'` writes one.

**read.** Each case goes by the routes in order, each only for what the ones before it leave open,
and a route refused for one table leaves the others read:

1. **SQL** (`--enable-data-tools`): the list (`D020S`), the titles (`D020T`) and the field texts
   (`D021T`), in every language, one read per table, side by side;
2. **RFC** (an RFC destination whose `rfc.allow` holds `SVRS_GET_VERSION_DYNP_40`): the elements
   and the flow logic of the active version, one call per screen, no class;
3. **a temporary class** (`--allow-workaround`), where RFC does not read them, for a screen RFC
   refused, and with `for_write`: the header, the containers, the fields, the
   flow logic and the params from `RPY_DYNPRO_READ`, which is not RFC-enabled, in one class for
   these screens (the server's prefix, `RSC_` and 8 hex digits), which also selects the screen
   tables the SQL read did not give; deleted at the end, also when a step failed.

What was not read comes first in the summary's `unread`, each `{ what, why, how? }`, `how` the
option that opens the route.

- **`programs`**: the programs whose screens are read — a report, a module pool, or a function
  group's main program (`SAPL` and the group's name).
- **`screens`** (optional): the screen numbers to read of each program; absent, every screen.
- **`for_write`** (optional): `true` reads by the temporary class alone, whole, in the shape
  `write` takes: an RFC read holds no header and no containers.
- Example: `{ action: 'read', programs: ['ZMY_MODULE_POOL'], screens: ['0100'] }`.

It returns `{ summary, data }`: `summary` holds `unread?`, `routes` (`sql`, `rfc`, `temporary-class`), `screens` (each `{ program, screen, type,
field_texts, fields?, elements?, flow_lines?, routes }`, the counts of what `data` holds), `absent?` and the
temporary class (`class_name`, `deleted`, `delete_failed?`); `data` each screen `{ program, screen,
type, titles, field_texts, header?, containers?, fields?, elements?, flow_logic?, params?, unread? }` — `type`
from `D020S`, else from the header (`N` normal, `M` modal dialog box, `I` subscreen, `S` selection
screen); `titles` by language, `{ E: … }`; `field_texts` by element and language; the header,
containers, fields and params with SAP's component names in lower case, a component left out where
it is initial; `flow_logic` its source lines. `elements`, in place of header, containers and
fields where RFC read the screen: each `{ type, name, text, line, column, length, format, input?,
required?, output?, from_dictionary?, function_code?, group1? … group4?, in?, step_loop? }`, `type` SAP's own word
(`TEXT`, `I/O`, `PUSH`, `CHECK`, `RADIO`, `CHTXT` and `RDTXT` the text of a check box and of a radio
button, `FRAME`, `OK`, `TABLE`, `TBSTR`, `SUBSC`, `CUCTR`), `in` its table control or tabstrip.

**write** changes the system through a temporary class (`(w)`): one screen, given in the shape
`read` answers it in `data` (`program`, `screen`, `header`, `containers`, `fields`, `flow_logic`,
`params`), is written by `RPY_DYNPRO_INSERT` inside a temporary class (the server's prefix, `WSC_` and
8 hex digits), only where the server allows temporary objects. A screen number the program does not
have creates the screen; one it has is replaced. `RPY_DYNPRO_INSERT` takes and releases the
screen's lock itself (`RS_ACCESS_PERMISSION`), records the change in the transport request given
(`RS_CORR_INSERT`; none for a local package), generates the screen (`GENERATE DYNPRO`) and
commits; the same class reads it back with `RPY_DYNPRO_READ`. SAP's refusal — its exception and its
message — is the run's error as SAP gives it; nothing is retried.

- **`screen`**: the screen, as `read` with `for_write` answers it; `type`, `titles` and `field_texts` are not
  written: SAP takes them from the header and the fields.
- **`transport`** (optional): the transport request, where the program's package needs one.
- Example: `{ action: 'write', screen: { program: 'ZMY_PROGRAM', screen: '0100', header: { … },
  containers: [ … ], fields: [ … ], flow_logic: ['PROCESS BEFORE OUTPUT.', 'PROCESS AFTER INPUT.'] } }`.

It returns `{ summary, data }`: `summary` `{ routes, written: { program, screen, created }, transport?,
generated, fields, flow_lines, class_name, deleted, delete_failed? }`; `data` the screen as SAP holds
it after the write, read back in the read's shape without titles and field texts.


#### adobe-form

Answers and changes: one Adobe form (on premise), whichever kind it is — a **new** one, made through
ADT with a service definition as its data provider, or a **classic** one, made in transaction SFP
with an interface. The form tools refuse to write a classic form (`CLASSIC_ADOBE_FORM`): ADT would
damage it. The run asks the repository search for the kind first; `summary` says it, with the
`routes` taken.

| `action` | New form | Classic form |
|---|---|---|
| `read` | the tools: source, layout, schema | the active version whole, with its interface: `SVRS_GET_VERSION_SFPF_40` and `SVRS_GET_VERSION_SFPI_40`, over RFC or called by a temporary class |
| `copy` | refused: create it from what `read` gives | SFP over RFC |
| `create` | the tools | SFP over RFC, with an interface of the type XML schema |
| `update` | the tools: data provider, layout | a temporary class: the layouts of the languages given |
| `activate` | the tools | the tools, this form alone |
| `delete` | the tools | SFP over RFC, which also deletes the generated function modules |

- **`action`**, **`name`** (required). `copy` takes `source`; `copy` and `create` take `package`;
  `create` takes `kind` (`new` or `classic`), `description` and, classic, `interface`; `update` takes
  `data_provider` and `layout` (new) or `layouts`, each `{ language, layout }` (classic); `read` takes
  `version`; a write takes `activate`, a new form's write `transport`. An argument of another action
  or kind is refused.
- Example: `{ action: 'update', name: 'ZMY_FORM', layouts: [{ language: 'E', layout: '<xdp…' }],
  activate: true }`.

**What it needs for a classic form.** SFP runs through `ABAP4_CALL_TRANSACTION`: an RFC destination
whose `rfc.allow` holds it (it can run any transaction the user may, so weigh that before allowing
it). `read` calls the two version reads over RFC where `rfc.allow` holds them, else in a temporary
class (`--allow-workaround`), deleted at the end; `interface_document` holds the interface's
parameters with their types, its global data and initialization code. Without both, or for the
inactive version, ADT's one layout is answered and `unread` names the rest first. `create` needs the SQL read
(`--enable-data-tools`) for the type of the interface: with one of the dictionary SFP ends in a
short dump, so it is refused. What is missing is refused before anything is written.

**Limits.** A classic form is copied, created, changed and deleted in `$TMP` alone: the request
screen of a transportable package is not answered. `update` replaces layouts and adds none in a
language beside those the form has; those it left are in `left`. `copy` and `create` overwrite no
form. Each write is judged by reading the form back, not by the transaction's return code; where the
form is not as asked, the run fails with SFP's messages (type, class and number).

It returns `{ summary, data }`: `summary` holds `unread?`, `action`, `name`, `kind`, `package`,
`routes` (`adt`, `sql`, `rfc-read`, `sfp-transaction`, `temporary-class`) and the action's own facts;
`data` the documents of a `read` — new `{ source, layout, schema? }`, classic `{ interface?,
descriptions?, layouts, document? }`, `document` the rest of the form as SAP writes it, its context
included — and is empty after a write.

#### read-modifications

Answers: SAP's log of modifications (`SMODILOG`) — which objects are changed, in which part, by
whom and by which request — which ADT does not serve. The analysis scripts find a modification by
the marks in its source and by the requests of a development; this log also holds a change made
without the Modification Assistant, which leaves no mark in the source, a change outside the code
(a screen, a table, a message), and one whose request is not known.

It reads the log with the SQL read where it is served (`--enable-data-tools`); without it, it says
so and reads nothing. It creates nothing. Corrections of SAP notes (operation `NOTE`) are no
development's modification: they are counted apart, per object and in all.

- **`objects`**: the changed objects, each a name in the object directory; a program also finds
  the changes logged for its includes (`MAIN_PROG`).
- **`packages`**: the packages whose objects are read (the log joined with `TADIR`).
- **`requests`**: transport requests or tasks; a task is read as its request, as the log
  names the request.
- At least one of the three; given together, the answer holds what any of them finds, a change once.
- Example: `{ objects: ['SAPMV45A'] }`, or `{ requests: ['<request>'] }`.

`summary` is `{ incomplete?, absent?, changes, note_corrections, without_request, routes, objects }` (`changes`
the number of changes of all objects, `objects`
their count), `data` the changed objects: each `{ object_type, object, changes, note_corrections }`, each change `{ part_type, part, element_type?,
element?, operation, main_program?, include?, user, date, time, request?, attributes? }` by date
and time — `part_type` and `part` the part changed (`REPS` an include, `METH` a method, `DYNP` a
screen …), `element_type` and `element` what in it (`PU` a form, `MODL` a module of a screen's
flow logic …), `operation` as SAP logs it (`MOD` a change made with the Modification Assistant,
`ALL` the whole part, `NEW`, `IMP` …), `attributes` the log's other columns that hold a value, in
lower case (`prot_only` `X`: only logged, without upgrade support). Measured on premise on a user
exit include changed without the Modification Assistant: `ALL` with `prot_only` `X`, and no mark in
its source. `request` is absent where the log holds none, and `without_request` counts those
changes. `absent` names each object, package or request asked for with no row in the log.

#### read-callers

Answers: who calls function modules and where messages are sent — each include whose code calls a
module (`CALL FUNCTION`, `CALL CUSTOMER-FUNCTION`) or sends a message (`MESSAGE`), and the programs
that include it — from SAP's cross-reference index (`CROSS`, type `F` for a module and `N` for a
message; the programs from `D010INC`). Use it where the where-used list answers a module empty:
for a customer exit (`EXIT_<program>_<number>`) SAP answers that its where-used list is unsupported
(measured on premise: `EXIT_SAPMM06E_012`), while the index holds its two calls; `GetWhereUsed`
says so first (`not_answered`) and names this script in its `next`, where the caller can run it,
else the SQL read of the index, where that is served. For where one message is sent,
`GetWhereUsed` reads SAP's where-used list of that message (`MSAG/NN`, `<class>|<number>`); this
script is the second route, from the index.

The index does not always record `CALL CUSTOMER-FUNCTION '<number>'` (measured on premise: no row
for `EXIT_SAPMV45A_002`, whose call a source search finds). The script searches no source: where a
customer exit is asked for, its answer says first (`callers_from`) that the exit's callers come from
the index alone, that no source search ran, and names `search-exit-callers-in-source`, the script
that searches the program's source — a heavy operation, run only after asking the user.

It reads with the SQL read where it is served (`--enable-data-tools`); without it, it says so and
reads nothing. It creates nothing.

- **`modules`**: the function modules, by name; a group is never needed.
- **`messages`**: the messages, each `{ class, number }`; the index keeps a message as its class
  filled with blanks to 20 characters, then its three-digit number.
- Give `modules`, `messages` or both. Example: `{ modules: ['EXIT_SAPMM06E_012'], messages: [{ class: 'FE', number: 752 }] }`.

It returns `{ callers_from?, modules?, messages?, absent?, incomplete?, routes }`: `callers_from`, first,
only where a customer exit is asked for (above); each module `{ module, callers }`, each
message `{ class, number, callers }` (the number three digits), each caller
`{ include, programs }` — `programs` the programs that include it (a main program, a function
group's `SAPL` program, a class pool), the include itself where no program includes it; `absent`
names each module, and each message as `<class> <number>`, the index holds no use of; `incomplete`
is there only where an SQL read served fewer rows than SAP counts.

#### search-exit-callers-in-source

Answers: the callers of customer exits from their program's source, where the index can miss them.
**A heavy operation: ask the user for confirmation before running it.** For each exit
(`EXIT_<program>_<number>`) it searches its program with every include its source names
(`SearchSource`, compact `HandlerSearch` `search_source`; a `SAPL` program as its function group) for
`CUSTOMER-FUNCTION`, once per program, and takes each statement naming the exit's number as a
caller, a comment left out. It reads every include of the program, so a large program takes minutes
(about five for `SAPMM06E`, measured on premise). `read-callers` and `read-enhancements`, which read
the index alone, name it in their answer. It creates nothing and reads no table.

- **`exits`**: the customer exits, by their function's name. Example: `{ exits: ['EXIT_SAPMV45A_002'] }`.

It returns `{ exits, absent?, incomplete?, routes }`: each exit `{ exit, program, callers }`, each caller
`{ include, programs }`; `absent` names each exit whose program's source was searched whole and holds
no call of it; `incomplete` is there only where a search was refused or left a source unread.

#### read-enhancements

Answers: the implementations of BAdIs and customer exits — which are there, in which enhancement
implementation or project, with which class, and whether each is active — which ADT lists for
none of them. Each one is read by ADT first; what only SAP's tables hold is then read by the SQL
read, else by a temporary class; `routes` names the ways that gave it:

- **`adt`** (first, always): a new BAdI's definition is found by its exact name (never a near
  one), its spot read for its interface, and the interface's where-used list names the enhancement
  implementations, each read for its implementations, classes and active state, inactive ones
  included. A classic BAdI's interface is `IF_EX_<name>`, SAP's convention, said by
  `interface_by: convention`; the classes its where-used list names are listed — its implementing
  classes, and any class that uses it —, SAP's proxy `CL_EX_` left out; SAP's example class
  `CL_EXM_IM_`, which an implementation may use as its class, is listed and named again in
  `example_classes`. A customer exit's function is read for its group and the code of each include
  it names; an include never created — the exit's code never written — is `created: false`. A new
  BAdI whose definition the search does not find is absent, and no table is read for it.
- **`sql`** (the SQL read, `--enable-data-tools`) adds what only the tables hold: a new BAdI's
  single use and default class from `BADI_MAIN`; for one ADT could not read (its definition, its
  interface or its where-used list not read), its spot from `BADI_SPOT` and the implementations
  `BADI_IMPL` holds, all active — its inactive ones, which only ADT lists, are the gap
  `inactive_unknown`. A classic BAdI from `SXS_ATTR`, `SXS_INTER`, `SXC_EXIT`, `SXC_ATTR` and
  `SXC_CLASS`, the package of each implementation from `TADIR`, with ADT's classes beside where the tables give the interface ADT read; a customer
  exit from `MODSAP`, `MODACT` and `MODATTR` (a project is active where its status is `A`), and who
  calls it from SAP's cross-reference index (`CROSS`, type `F`) with the programs of each calling
  include (`D010INC`), as `read-callers` reads them, beside its group and includes.
- No route searches a customer exit's program source: its callers come from the index alone (on
  route `adt`, none is read), and the answer says so first (`callers_from`), naming
  `search-exit-callers-in-source`, a heavy operation, run only after asking the user.
- **`temporary-class`** (no SQL read, `--allow-workaround`): the same tables, read by one
  temporary class, deleted at the end; the same answer.

Where neither is served, what only the tables hold is a gap: single use and default class, a
classic implementation by name, its activity and whether it uses the example class, the SAP
enhancement, project and callers of a customer exit.

It creates nothing but the helper class, and reads nothing over RFC.

- **`badis`**: new BAdIs, each a name, or `{ name, interface?, spot? }` where these are known: a
  value given is used as it is, and ADT then searches nothing.
- **`classic`**: classic BAdIs, each a name, or `{ name, interface? }`.
- **`functions`**: customer exit function modules (`EXIT_<program>_<number>`).
- **`facts`**: the `enhancement_calls` table a `code-facts` run stored: each BAdI named there, a
  classic one with its interface where the row has it, and each customer function by its main
  program.
- Example: `{ badis: ['BADI_SD_SALES'], classic: ['ME_GUI_PO_CUST'], functions: ['EXIT_SAPMM06E_012'] }`.

It returns `{ callers_from?, routes, badis, classic, functions, absent?, gaps?, incomplete?, class_name?, deleted?,
delete_failed? }`: each new BAdI `{ badi, spot?, interface?, single_use?, default_class?,
implementations }`, each implementation `{ implementation, enhancement, class?, default?, active? }`;
each classic one `{ badi, interface?, interface_by?, multiple_use?, filter_type?, internal?,
migrated_to?, implementations? | classes?, example_classes? }`, each implementation
`{ implementation, class?, package?, active }`; each customer exit `{ function, enhancement?,
projects?, callers? | function_group?, includes? }`, each caller `{ include, programs }` (the
programs that include it, the include itself where none does), each include `{ include, lines?,
created? }`. `gaps` names each thing not known, `{ target, code,
message }`. `absent` names each name SAP knows nothing of — on route `adt` alone only a new BAdI whose
definition is not found.

#### read-program-enhancements

Answers: every enhancement of a program — each enhancement implementation hooked into it, explicit
or implicit, and its customer exits with the projects that hold them — in a few SQL reads, whatever
the program's size. ADT reads a program's enhancements only include by include (`GetEnhancements`
with `include_nested`, compact `HandlerRead` `PROGRAM` `part: enhancements`): one request for each
include, minutes for a large module pool. BAdI calls (`GET BADI`, `CL_EXITHANDLER`) are in the
source, not in these tables: search the includes for them.

It reads with the SQL read where it is served (`--enable-data-tools`); without it, it says so,
naming the include-by-include ADT read, and reads nothing. It creates nothing. Six reads, one after
another: `ENHINCINX` by main program, the packages (`TADIR`) and kinds (`ENHHEADER`) of what it
names, `MODSAP` (type `E`, `EXIT_<program>_<number>`), `MODACT` and `MODATTR`.

- **`programs`**: the main programs, by name — a module pool, a report, a function group's `SAPL`
  program. Example: `{ programs: ['SAPMV45A'], packages: ['Z*', '$TMP'] }`.
- **`packages`**: only the implementations of these packages, each a name or its start and `*`. The
  others are counted by package in `left_out`; one whose package is not known is given. Customer
  exits have no package and are given all.

It returns `{ programs, left_out?, absent?, incomplete?, routes }`: each program `{ program, implementations, exits }`,
each implementation `{ enhancement, package?, kind?, point, mode, include }` — `kind` as `ENHHEADER`
keeps it (`HOOK_IMPL` a source code plug-in, `BADI_IMPL` a BAdI implementation …), `point` the place
it is hooked into as SAP names it (`\PR:<program>\EX:<point>` an explicit point or section,
`\PR:<program>\FO:<form>\SE:BEGIN` an implicit one at a form's start …), `mode` as SAP keeps it
(`S` static, `D` dynamic) —, each customer exit `{ function, enhancement, projects }`, each project
`{ project, status, active }` (active where `MODATTR` has status `A`). An implementation's code is
read with `GetEnhancementImpl` (compact `HandlerRead` `ENHANCEMENT_IMPLEMENTATION`), a customer
exit's code and callers with `read-enhancements`. `absent` names each program the tables hold no
enhancement of; `incomplete` is there only where an SQL read served fewer rows than SAP counts.

#### read-program-includes

Answers: which includes a program has, every level, in one SQL read of SAP's program index
(`D010INC`): the includes its active version was generated with. It needs the SQL read
(`--enable-data-tools`) and creates nothing.

- **`program`**: the main program. Example: `{ program: 'SAPMV45A' }`.

It returns `{ summary, data }`: `summary` `{ incomplete?, routes, program, absent?, includes, by_start?,
not_includes? }` — `includes` their number, `by_start` that number by the first six characters of
the name (a start fewer than five share under `others`), `not_includes` the index's other entries
counted (`parts` of class pools and enhancement implementations, `type_groups`, `system`), `absent`
where the index names nothing for the program —; `data` `{ includes }`, every name in order. On
premise only.

#### read-atc-setup

Answers: how ATC is set up on the system. **It changes no setting, and neither does any other script
or tool here**: the settings hold for everybody and belong to the ATC administrator, who changes them
in transaction `ATC`.

- **`adt`**: the check variant a run uses by default, its checks, and the reasons and validities an
  exemption may name.
- **`sql`** (`--enable-data-tools`): what ADT serves nowhere — the configuration (`SATC_CI_CF`:
  which transports are checked at release, which findings block it, which are only told at it, what
  pseudo comments do), each setting with
  SAP's own words for its value in the logon language; the priorities that differ from their defaults
  (`SATC_CI_CF_P_E`, those alone); and the exemption policy (`SATC_CI_CHECK_POLICY`).

Without the SQL read the answer opens with `unread`, naming what is missing and how to open it.
It takes no args. It returns `{ summary, data }`: `summary` `{ unread?, routes, system_variant, configurations,
counts }`, each configuration `{ name, check_variant, checked_at_release, release_check_flags, blocks_release, informs_at_release, release_check,
pseudo_comments, changed_at, changed_by }` with the settings as `{ value, means? }` (`checked_at_release`: see
[ATC](ATC.md#what-is-checked-at-transport-release)); `data` `{ checks,
named_by, exemption_reasons, exemption_validities, changed_priorities, exemption_policy }`. Measured on premise,
2026-12-31, on a system with no exemption policy and no changed priority. On premise only.

#### atc-variant-usage

Answers: where a check variant is used, before it is changed or deleted — the ATC configurations and
run series that name it, the Code Inspector inspections on it, how many ATC results were made with
it, by whom and when last, how many worklists, and the variants it stands for (`SCICHKV_ALTER`).

It reads with the SQL read alone (`--enable-data-tools`); without it, it is not listed. A tool that
names the variant on each run shows only in the results it made.

- **`variant`**: the check variant's name. Example: `{ variant: 'ZMY_CHECKS' }`.

It returns `{ summary, data }`: `summary` `{ unread?, routes, variant, configurations, run_series,
results: { count, users, latest? }, worklists: { count, latest? }, inspections, stands_for }`; `data`
`results_by`, each user with the count of their results and the latest, and the run series and the
inspections, one by one. On premise only.

## On our binaries

Every binary of this repository — stdio and Streamable HTTP, core and compact, under either set — registers the guides and the script library, unless the operator hides
either:

| CLI | Environment | YAML | Values |
|---|---|---|---|
| `--script-library=off` | `MCP_SCRIPT_LIBRARY=false` | `script-library: { enabled: false }` | `on`, `off`, `true`, `false`, in any case; default `on` |
| `--guides=off` | `MCP_GUIDES=false` | `guides: { enabled: false }` | `on`, `off`, `true`, `false`, in any case; default `on` |

Hidden, nothing of the library is listed, read or run: its catalogs leave `ListResources` and
`resources/list`, and a library URI answers `resource_not_available` to `ReadResource`, to the run
tool by `script_uri` and to a script's sub-run (natively, "resource not found"). The guides stay;
the server's instructions lose the library's lines. Any other value stops the start in fixed words,
`Invalid --script-library: must be on, off, true or false`, without repeating it
([CLI options](CLI_OPTIONS.md), [YAML config](../configuration/YAML_CONFIG.md)).

`--guides=off` hides the server's guides the same way, so that the same case can be run with and without
them: `FindGuide`, `ReadGuide` and `FindTool` are not listed (`FindScript` is, compact's `HandlerScript` `find` too: it belongs to the library), no `mcp-abap://guide/…` resource is
listed or read (a guide URI answers `resource_not_available`), the prompt catalog is gone, and the server's
instructions and tool descriptions say nothing of a guide — the server's description then names no starting
point. Guides of your own are still listed and read with the resource tools, where those have a store. A prompt of your
own keeps the guides it names, also one of the server's that cannot be read then. The library is served either way; with both off, the server serves no provider at all. Any
other value stops the start in fixed words, `Invalid --guides: must be on, off, true or false`.
An embedder has no option for it either: it does not register `guidesProvider()`.

An embedder has no option for it: it registers `scriptLibraryProvider()` with its server, or does
not. Registering both, it gives the guides the same library, so a guide names a library script
only where it is served:

```ts
const library = scriptLibraryProvider();
const resourceProviders = [guidesProvider({ library }), library];
```

### The prompt catalog

The guides offer the prompt catalog (`ResourceProvider.prompts`), listed after
lib's nine operation prompts where `--tool-prompts=on` lists them (off by default: the catalog
alone): the prompts that state a **goal** and the profile whose tools reach it; one per
workaround with **tools** the model calls itself; and the **scripts** prompts, one run of a script. The
[prompts of your own](OWN_PROFILES_PROMPTS_GUIDES.md#a-prompt) follow them.

```
operations (lib, every registration)    create, get, update, delete, activate, check,
                                        unit_test, where_used, transport
core | compact
├─ goals        <profile>-<goal>        under every profile
│  ├─ read-code    explain-development, write-specification, find-business-rule,
│  │               find-enhancements, find-authorization-checks
│  ├─ model        trace-field, find-reusable-api, package-overview, check-data
│  ├─ changes      examine-change
│  ├─ quality      check-quality
│  ├─ development  write-code, build-alv-report, implement-badi, modify-standard,
│  │               build-pdf-form, change-sapscript-form, user-exit, build-data-model,
│  │               build-service, test-code, fix-findings, prepare-transport,
│  │               restore-version, delete-objects, use-abapgit
│  ├─ support      analyze-dump, analyze-execution, analyze-failing-request,
│  │               find-message-origin, find-missing-authorization
│  ├─ debug        debug-program
│  └─ tiny         write-script, write-prompt, write-guide, write-profile (your own work)
├─ tools        workaround-<name>       under the profile `full` alone
│                  helper-class, run-sequence, customizing, logs, texts,
│                  field-catalog, transport-keys, version-history, class-enhancement
└─ scripts      <group>-<name>-script   under `tiny` and `full`; under `read-code` the next three
   ├─ analysis     explain-development, examine-change, write-specification
   │               (each its composing script), and the eight per-script prompts
   │               analysis-corpus, -where-used, -development, -call-graph,
   │               -dependency-graph, -code-facts, -excerpt, -classes
   │               (one run of that script)
   ├─ support      script-generation (the model's own scripts: the steps to write one)
   └─ workaround   logs, texts, field-catalog, transport-keys, version-history,
                   class-enhancement
```

Core and compact with `--set rw --profile full`, on `onprem` with the library and the default nesting depth of 3 list, without `--allow-workaround`, 59 catalog prompts
(36 use cases with the four of your own work, 9 workarounds with tools, 14 scripts) where the data tools are on too, which `model-check-data` needs; the
profile `tiny` lists all but the nine. A nesting depth below 2 leaves out `analysis-write-specification-script`, whose
script runs a composing one. A use case's prompt
holds the goal, what you want to know or ask for, the values you give as you gave them, and the profile, in XML
sections; where another profile is in use it asks for `UseProfile` first. `promptText` of
`@mcp-abap-adt/lib/embeddable` renders it; an embedder's own prompts may use the same. The eight per-script prompts
keep the name of their script. Development and support have no library script, and neither have the
workarounds `helper-class`, `run-sequence` and `customizing`, which have a tools prompt alone.
`support-script-generation-script` is a scripts prompt with no library script: the scripts are the
model's own, so it shows the steps — look for a library script first, compose library
scripts, read in parallel within `mcp.parallelCalls`, store results in resources, keep each run
within the client's limit for one call, try a small input first — and takes `client` for lib's
script-run paragraph: stages that each fit Claude Code's per-tool time limit,
`tool_timeout_sec` (Codex) or `timeoutSeconds` (Antigravity), or the client's per-tool limit.

Every count is a ceiling. Nothing switched off is shown — no prompt, no route inside one, no step
and no library script for something the server does not serve:

- **without the guides** (`--guides=off`, a plain registration, an embedder without
  `guidesProvider()`) no prompt of the catalog: the operation prompts with `--tool-prompts=on`, your own, and
  `choose-profile` where `UseProfile` is served;
- **on `legacy`** no scripts and no workaround prompt: no code runs there;
- **no tool a goal needs**: its prompt is not listed; where another profile is in use, by the tools
  `UseProfile` would leave the model, and a goal a script reaches needs the script run (`--set ro`: none that creates, changes or
  deletes; without the data tools: no `model-check-data`); without `UseProfile`, none of a profile not in use but
  the four of your own work, which are listed under every profile where their writing tool is served;
- **a tool or a value denied** (or script-only, for a tools prompt): a step that needs it
  is left out, a page or a row that requires it is not listed, and a tools prompt with no step left
  to take (a served tool, tool hint or workaround) is not listed;
- **the library off**: no scripts prompt but `support-script-generation-script`, whose library step
  is left out;
- **the run, `ListResources` or `ReadResource` not the model's**: no scripts prompt — the model
  launches the run and reads what it stored;
- **a nesting depth of 0**: neither `analysis-explain-development-script` nor `analysis-examine-change-script` (their composing
  script runs scripts by URI); the eight per-script prompts stay;
- **a nesting depth below 2**: no `analysis-write-specification-script` (its script runs `development-overview`, which runs
  scripts in turn);
- **`cloud`, or no system kind stated**: no `customizing`, `logs`, `texts`, `field-catalog`,
  `transport-keys` or `version-history` prompt (function modules checked on premise only), and no
  `class-enhancement` prompt (`TRDIR` and `READ REPORT`, checked on premise only); their
  scripts carry `@kind onprem`);
- **`--set ro`**: no workaround prompt (a helper class is written);
- **a profile other than `tiny` and `full`**: no workaround prompt, and no scripts prompt but the two composing ones under
  `analysis`;
- **the profile `tiny`**: no tools prompt; a workaround's tool step is worded as a call inside a script of the model's
  own (its scripts reach the whole set, unless the access lists narrow it).

`client` (claude, codex, antigravity, other) shapes only the scripts prompts' launch paragraph (on
`support-script-generation-script`, its script-run paragraph). See
[MCP Prompts](PROMPTS.md#the-prompt-catalog) for every prompt and its arguments.

## Native resources

`resources/list` answers one entry per resource: its `uri`, `name` (the URI again — resources carry
a description, not a name), `description` and `mimeType`. `resources/read` answers the resource's
text and MIME type. There is no subscription and no paging. A URI nobody serves answers MCP's
"resource not found" (`-32002`).

The two methods follow the access configuration: `resources/list` is served only where
`ListResources` is one of the model's tools, and `resources/read` only where `ReadResource` is. A
server that denies the tool answers the method "method not found" (`-32601`), so the protocol is
never a way around a deny.

A provider may serve a URI it does not list. A library script, for example, appears only in its
group's description, not in the listing, and `resources/read` of its URI still returns it, as
`ReadResource` does.

### On stdio: everything the session reaches

On the stdio binaries the process is one session, and the native methods are answered inside it:
the resources the session wrote, then the providers' entries, exactly as `ListResources` lists them.
An embedded server serves the session's resources natively only where its host opts in.

### Over Streamable HTTP: the providers only

Over Streamable HTTP a session is named only by its `state_handle` (the long session `SessionOpen`
opens). The server keeps no session of its own between requests, so a request that carries no
handle reaches no session's state. The protocol's `resources/list` and `resources/read` have no
place for a handle, so the server does not take one from them, not even from an
`x-mcp-state-handle` header: there the native methods serve the providers' entries alone — no
resource a session wrote, the session's or a global one. The written resources
stay where they always were: `ListResources` and `ReadResource` with the `state_handle`.

## For embedders

`BaseMcpServer` sends the instructions and serves the native resources itself. An embedder with its
own `McpServer` uses `instructionsFor` and `registerNativeResources` from
`@mcp-abap-adt/lib/embeddable`, or `HandlerExporter`'s `instructions()` and
`registerNativeResources(server, transport)`: see [the embedder's guide](../../src/embeddable/docs/ARCHITECTURE.md).

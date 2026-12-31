# @mcp-abap-adt/script-library

The **script library** of the MCP ABAP ADT server: ready scripts under
`mcp-abap://library/<group>/<name>.js` and one catalog per group under `mcp-abap://library/<group>`.
The model runs a library script by its URI (`RunScript({ script_uri, args })`; `HandlerScript` `run` on
the compact binaries, the script the one item of its `runs`), so the script's code never enters its context. The package is one resource
provider (`ResourceProvider` of [`@mcp-abap-adt/lib`](https://www.npmjs.com/package/@mcp-abap-adt/lib));
a host registers it on its server, and an application embedding lib registers it to serve the
library too. An embedder that does not want the library does not register it.

```ts
import { scriptLibraryProvider } from '@mcp-abap-adt/script-library';
import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';

// `resourceProviders` of a BaseMcpServer subclass or of HandlerExporter.
const exporter = new HandlerExporter({
  // … the exporter's options
  resourceProviders: [scriptLibraryProvider()],
});
```

`scriptLibraryProvider()` serves the shipped scripts; `scriptLibraryProvider({ scripts, useTexts })`
serves others (`LibraryScript[]`, and a `UseText` per group from `parseUse`).

## What it serves

| URI | Kind | What it holds |
|---|---|---|
| `mcp-abap://library/<group>` | `catalog` | The group's catalog, generated from the scripts' headers: its use text and, for each script this server lets the caller run, its `@purpose`, its section of the use text, its args in brief, the kinds of data it stores, the **Here** line (what a run does on this server, from `@route`), an example run and where its header is read whole (`FindScript` by its name, or `ReadResource` of its code). Every catalog holds at most 32,000 bytes under every view (`catalogPerServer.test.ts`): Claude Code keeps a tool answer of up to about 50,000 characters inline and saves a longer one to a file, showing a 2 KB preview (measured in the bench's runs, 2026-12-21). |
| `mcp-abap://library/<group>/<name>.js` | `script` | The script's code, in the server's set. Its description is its interface on one line. |

`ListResources` lists each catalog, then each visible script of its group, the script's description
its interface on one line from its header — `name(args: types) → { fields } — what it does` (an
enum's values, `?` after an optional arg, `give a, or b` for alternatives; the answer's top-level
fields from `@output`, a scalar one with its type), the description saying whether it stores
resources: `ListResources({ query: "library" })` finds them, so the model needs neither the catalog
nor the code to call a script right.

**The run tools list them too.** `scriptInterfaces(view)` answers the visible scripts with their
group, URI and typed header, and the server puts them into the descriptions of its run tools
(`RunScript` and `RunScripts`; compact `HandlerScript`) as a generated
library section: one entry per script, by group — its URI, its `@description`, and its args in full
(each type, an enum's values, `?` after an optional one, the mode an arg belongs to as its
description opens `With …:`, and `give a, or b` for alternatives), then `returns:` with the fields
its answer holds (`@output`). The tool list is what a model
always reads, so it calls a library script right without a catalog read. Where the library is off,
or none of its scripts is visible, the section is absent. The server's instructions carry one line
of this provider: "The ready scripts of the library and their interfaces — what each does and
returns, its args with their types and modes — are listed in RunScript's description: run one by
its script_uri with those args. `ListResources` with query `library` lists them too, with each
group's catalog." (`HandlerScript`'s on compact.)

Everything is decided from the server's `ProviderView` when it is asked:

- **The set.** A script exists in a core and a compact version (`scripts/<group>/core/` and
  `scripts/<group>/compact/`). A server is served the version of its own family — core takes
  core, compact takes compact — under the one URI, so the model sees one URI per script.
- **Visible.** A script is visible when all of these hold:
  - code runs on the system (`view.codeRuns`): not on a legacy system, where nothing runs code
    through ADT (owner, 2026-12-15);
  - every tool its header names in `@calls` is a tool scripts may call on this server
    (`view.scriptTools`), and where `@calls` names a value (`@calls HandlerWrite create CLASS`), the
    tool's registered schema offers it in a dispatch field (lib's `offersValue`, the check the
    guides' tool links make) — a value the access configuration denies is cut from the schema, so
    the script is hidden;
  - with `@kind`, the server states that system kind (`view.systemKind`); a server that states none
    shows no script carrying `@kind`;
  - with `@rfc <MODULE>`, the instance's connection is an RFC one (`view.rfc.connected`: the
    instance's connection type — the host's `connectionType`, else its connection context's) and
    every module it names is on the operator's allow list (`view.rfc.modules`, `rfc.allow` in the config file); `@rfc [<MODULE>]` hides
    nothing;
  - with `@runs`, every script it names is itself visible, of the same set, and a script may run a
    script by its URI on this server (`uriRunnable(view, 'script')`, so `nestingDepth` ≥ 1), and
    the levels its runs go below it — one for a script that runs scripts, two for one that runs a
    composing script, one more where only a script can run it — are within `nestingDepth`;
  - it can be run by its URI: by the model (`uriRunnable(view, 'model')`) or by a script
    (`uriRunnable(view, 'script')`).

  A value the script sends but does not name in `@calls`, denied, is refused at the call, and the
  script ends with that error.
- **Hidden.** A hidden script is not in its catalog — neither its block nor its use section — and
  reading or running it by its URI answers `resource_not_available`, from the model and from a
  script. A catalog with no visible script is neither listed nor read. A script's run of any URI
  beyond the server's nesting depth is refused `script_nesting_depth` before anything is read, so
  that answer says nothing about the URI either.
- **The example** is the shallowest run the view allows: the model's own run
  (`RunScript({ script_uri, args })`, `HandlerScript({ action: 'run', runs: [{ script_uri, args }] })` on compact) where the model can run it by
  its URI; else one level deep, a script running it (`mcp.call('RunScript', { script_uri, args })`).
  Never deeper. The args name each of the script's required args (where none is required, those
  of the first alternative of `anyOf`), not its optional ones, with no value filled in. A script reads the run's bound of calls in flight from
  `mcp.parallelCalls` and spreads its calls over session keys `0 … mcp.parallelCalls - 1`; it
  takes no argument for it.

## What a script answers

Each script answers what its header declares: `@output` is the JSON Schema of its answer, and its
`@description` says in words what it returns and whether it stores resources — or, with no
`@output`, that it returns nothing. Nothing is stored by rule: a script may store nothing and may
return nothing.

What it returns depends on the script. One that collects facts answers them as data. One that prepares
a document (a specification, a report to hand on) writes the document into a session resource with
`WriteResource` and answers its URI: the document is the result. The name and the `@description` say
what the script itself does, which facts it gives and how it gets them, never the task its answer is
used for.

The analysis group ships, beside its single scripts (`development`, `corpus`, `call-graph`,
`dependency-graph`, `code-facts`, `where-used`, `excerpt`, `classes`, `read-sapscript-form`), one composing script per use case —
`development-overview` and `impact-analysis`. Each runs the scripts
it composes by their URI, one level down (`RunScript`, compact `HandlerScript` `run`), declares them
with `@runs`, writes the record of its runs to one resource and answers every URI the runs gave
with their counts; a run that fails ends it with that run's error as JSON naming the inner script
(`{ script, state, error }`). Where a script may not run a script they are not listed.

**What a script answers.** A script returns `{ summary, data }` and decides nothing about where the
answer goes: `summary` is what the task needs, short and structured, `data` is the rest, with no other
key beside them. The run measures the answer against the server's threshold
(`--script-answer-max-kb`): at or below it the model gets the result whole; above it the model gets
the `summary` and `data_stored`, the URIs of session resources that hold the `data`, read with
`ReadResource` (a result of any other shape is stored whole and the model gets its shape). A script
stores a resource itself only for what another script reads next — a chain passes its URIs on. The
analysis scripts do: the code and the tables they read stay in session resources (`WriteResource`),
which the next script or `excerpt` reads by its URI, and their descriptions say so. In `summary` they
answer, as `@output` declares,

- `unread`, the first member and only where something is missing: `{ what, why }` each, one entry for
  each kind of gap, `what` naming all it concerns; the gaps one by one are in the resources. What is
  not known is said so, never answered as none;
- `resources`: each resource it wrote, `{ uri, holds }`, `holds` one line saying what it holds —
  the URIs are always in the answer's text;
- `next`: the steps that read on, each `{ read: <uri>, for }` (a resource to read) or
  `{ run: <script URI>, args, for }` (a library script to run, its arguments ready, a value in
  angle brackets the caller's), `for` one line saying what the step gives;
- `evidence` (`where-used`, `code-facts`): in plain sentences made from the run's own counts, what is missing first, where the
  result comes from and whether it is whole, what was read of how much, and where the knowledge of
  the script ends; never more than the run established. `cautions`, only where one applies to the
  result, each with the number of lines it applies to; the general limits of a method stay in the
  header;
- what the next step needs: counts, the URIs a chain passes on (`index_uri`, `graph_uri`, …).

Their `data` is the result itself in short — the objects, the uses, the calls, the rows of the
tables —, so a small one is in the answer whole and needs no further read. A composing script answers
the `unread` of its runs together and the `data` of the run its question is about; its record holds
the summaries of the runs, not their `data`.

Four workaround scripts (`read-callers`, `read-enhancements`, `read-program-enhancements`,
`search-exit-callers-in-source`) still answer flat: `resources` and `next` as above, `stored_in` (one
sentence: "Stored in N resources of this session; read <URI> first."), `stored`, the count of units,
the route taken and the class.

The handler's threshold is the server operator's, not the script's. The store has a limit per
resource too (the server operator's `--resource-max-mb`): a result that can grow with what it
reads is split by its natural unit (a job, a log, a document, an object, a request, a version) into
resources of their own, listed in an index, so a broad read is not refused whole. A unit the store refuses alone is named in the answer
with the store's words, and the rest is stored.

The library's unit tests check every run of a shipped script against its header
(`src/__tests__/quickjsRun.ts`): args its `@input` refuses must make the script fail too, its
answer must match its `@output`, and where its `summary` declares `resources` the answer keeps the
contract above (`answerContractRefusal`).

## The header

Every script starts with a `/** … */` block: its typed header — the one source of its interface,
read by lib's `parseScriptHeader` (plain code, the JSON with `JSON.parse`) — and the library's own
tags. `parseHeader(code)` returns the header or what is wrong with it. The format of the typed
header, which any saved script may carry too, is in
[Script runs](../docs/user-guide/SCRIPT_RUNS.md#a-scripts-typed-header).

```js
/**
 * @script read-package
 * @description Reads a package's objects. Returns the URI of the index resource and the
 * counts; stores one resource per unit in session resources.
 * @input {
 *   "type": "object",
 *   "properties": {
 *     "package": {"type": "string", "description": "The package to read"}
 *   },
 *   "required": ["package"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: the URI of the index resource and the counts. data: { objects }.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {"index_uri": {"type": "string"}, "units": {"type": "integer"}},
 *       "required": ["index_uri", "units"]
 *     },
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @calls GetPackageContents
 * @calls ReadResource
 * @set core
 * @group analysis
 */
```

| Tag | |
|---|---|
| `@script <name>` | The script's name: its file name without `.js`. Required. |
| `@description` | In words, what the script returns and whether it stores resources, or that it returns nothing. Lines that are not a tag continue it. Required. |
| `@input <JSON Schema>` | What `args` must be: an object schema; the server checks a run's args against it before the run starts. Required. Its top-level `description` is the catalog's "What it does". |
| `@output <JSON Schema>` | What the script returns; absent, it returns nothing. |
| `@purpose <sentence>` | What the script does, in one sentence of at most 160 characters (`PURPOSE_MOST`) opening with a verb and ending with a full stop: the first line of its catalog block. Optional; every shipped script has one. Otherwise refused (`@purpose is longer than 160 characters`, `@purpose opens with a verb`, `@purpose is one sentence ending with a full stop`). |
| `@calls <tool> [<action> [<TYPE>]]` | One per tool the script calls. Required, at least one plain. After one space, the one value of a dispatch field (`object_type`, `action`, `operation`, `target_type`) it sends (`@calls HandlerGet CLASS`), or an action and the type it works on (`@calls HandlerScript run`); a tool called with several values takes one `@calls` per value; more is refused (`@calls takes a tool and at most an action and a type`). `[tool]` marks a tool the script calls only where it is served and does without elsewhere: the catalog does not hide the script for it, and names it where it is served. |
| `@runs <group>/<name>` | One per library script this script runs by its URI (a composing script). Optional. Anything but `<group>/<name>` is refused (`@runs names <group>/<name>`). |
| `@stores <kind>` | One per kind of data the script stores in a resource, a short kebab-case name (`corpus-index`, `development`), with `.` and a part where it stores a part an arg takes alone (`code-facts.enhancement_calls`). Optional. An arg declares the kind it takes with `"dataKind"` in `@input` (`"index": {"type": "string", "dataKind": "corpus-index", …}`), whoever made that data: a run of this session, a resource of an earlier run, the user. The script's catalog block names the kinds it stores (`- Stores: <kind>`); scripts whose input data is at hand go in one `RunScripts` call (`HandlerScriptRuns` on compact), as the server's instructions say. Words for the model; no run checks a kind. `scriptDataKinds.test.ts` fails where an arg that takes another script's result — its name (`development.js`, `the corpus script`) or a URI field another script answers (`index_uri`) — has no kind, where a kind taken is stored by no shipped script, where a script that answers such a field lacks the `@stores`, or where the two families differ. Anything but a kind is refused (`@stores names a kebab-case kind, with a .part where it stores a part`); so is a `dataKind` of another shape (`must be a kebab-case name, with a .part where it takes a part`). |
| `@rfc <MODULE> [writes]` | One per function module the script calls with `mcp.rfcCall` and cannot do without: the script is listed only on an RFC destination whose allow list holds every one, and a run where one cannot be called is refused before its code runs, naming it. `[MODULE]` marks a module it calls only where allowed, with another path elsewhere: the catalog does not hide the script for it, and names it where allowed. `writes` after the module is the author's word that the module changes the system: the catalog's Here line says the run changes the system over RFC with it `(w)`, and `--init-conf` marks it `(w)` under `rfc.allow`; the server does not check it. Optional. Anything else is refused (`@rfc names one function module, or [one] where optional, with writes after it where the module changes the system`). |
| `@tables <TABLE>, …` | The tables the script reads with the SQL read tool (`GetSqlQuery` / `GetTableContents`, compact `HandlerGetData`), so an operator knows what to put in `restrictions.allowed-tables`; `--init-conf` lists them under the script. Words for the operator; no run checks them, and `tablesDeclared.test.ts` fails where a shipped script's code reads a table its tag leaves out, or the tag names one the code does not read. Optional; one tag or several. Refused: anything but upper-case names of `A`–`Z`, `0`–`9`, `_`, `/` up to 30 (`@tables names upper-case table names (A-Z, 0-9, _ and /, at most 30), separated by ","`), and a tag without the SQL read tool in `@calls` (`@tables needs the SQL read tool in @calls: …`). |
| `@needs <capability>, …` | The capabilities the script cannot do without, as `mcp.capabilities()` names them (`datapreview/freestyle`, `oo/classrun`, …): a tool it calls for one is refused on a system whose discovery does not serve it. Optional; one tag or several. Refused: a name that is no capability (`@needs names capabilities as mcp.capabilities() names them, separated by ","`). |
| `@route <name>: <means>, …[; when <words>]` | One per way the script reads, in order of preference (see "What a run does here"). Optional. Refused: another form (`@route is <name>: <means>, …[; when <words>]`), a name given twice (`@route <name> is given twice`), a tool no `@calls` names, a module no `@rfc` names, `temporary-class` without the class tools in `@calls`. |
| `@kind onprem\|cloud` | The one system kind the script is listed on. Optional; absent, every kind. Every workaround script carries `@kind onprem`. Another value is refused (`@kind must be onprem or cloud`). |
| `@set core\|compact` | The set of tools the script is written for. Required. |
| `@group` | The group it belongs to. Required. |

The `@script`, `@set` and `@group` must be the script's file and directories
(`scripts/<group>/<set>/<name>.js`): `npm run library:generate` refuses a script whose header says
otherwise, naming its file.

### What a run does here: `@route` and the Here line

Every script declares the ways it can take with `@route`, in order of preference, and its answer
names those it took in `routes`, a list:

```
 * @route rfc: rfc RFC_READ_TEXT; when texts named by their whole key, language included
 * @route sql+temporary-class: tool GetSqlQuery, temporary-class
 * @route temporary-class: temporary-class
```

`<name>` alone, for a way that needs only the tools `@calls` names, or
`<name>: <means>, …[; when <words>]`. The name is one of the library's: `adt` (the server's own
tools), `sql` (the SQL read), `rfc-table` (`RFC_READ_TABLE`), `rfc` (another function module),
`temporary-class`, and `library` (what an earlier script stored, nothing of the system). `+` joins
two taken together; the answer lists each by itself. A script gives a name of its own only where
two of its routes need the same means (`rfc-read`, `rfc-write`). `@output` declares `routes`: a
required list whose values are the names declared, or, in an answer `{ summary, data }`, said in the
words of its summary. `npm run check:sources` checks all of this (`libraryScriptRoute.test.ts`), and
`routeOrder.test.ts` compares the `routes` a run answers with the calls it made. Each means is
`tool <Tool>` (a tool its `@calls` names, served to scripts), `rfc <MODULE>` (a module its `@rfc`
names, on the allow list of the run's RFC destination) or `temporary-class` (the server allows
temporary objects, and `@calls` names the class create and delete tools); `when` names the case the
route serves. Its catalog block and `FindScript` (compact: `HandlerScript` `find`) carry the **Here** line, built from the server's
view (`hereWords`): the routes this server gives, up to the first that serves every case, each with
what a run does — "reads only, with T / over RFC with M", or "creates a temporary class in $TMP
under the prefix ZCL_TMP_, runs it to read, and deletes it at the end" (`view.temporaryObjects`, the
package and prefix the server states). Where the server gives none, the script is not listed
(`noRouteRuns`), nor its prompt offered: a script none of whose routes runs here is hidden (owner,
2026-12-23). A script whose routes need only the tools it calls gets no Here line and is not judged by routes.

## `USE.md`

Each group has a handwritten `scripts/<group>/USE.md`, its catalog's text:

- **an intro** before the first heading, which names no script;
- **one section per script**, headed `## <name>`: one paragraph, what it answers and when to use
  it, rendered under the script's purpose. Everything else — how it works, its args in words, its
  modes — is in its header (`@input`, its arg descriptions, `@output`), which `FindScript` (compact: `HandlerScript` `find`) answers
  for one script by its name. It describes only that script;
- **composition sections**, headed `## composition: <name>, <name>…`: how the named scripts combine,
  in which order and what passes between them. They are rendered after the single ones.

A section is rendered only when every script it names is visible. A `## ` line inside a fenced code
block (`` ``` `` or `~~~`, closed by a run of the same character at least as long) is not a heading.

## Adding a script

A script is added by pull request:

1. Write `scripts/<group>/core/<name>.js` and `scripts/<group>/compact/<name>.js`, each with a
   complete header — its interface (`@script`, `@description`, `@input`, `@output`) the same in
   both; the compact one calls the compact tools.
2. Add its section to `scripts/<group>/USE.md` (and a composition section where it combines with
   others).
3. Run `npm run pieces:generate` at the repository root (`npm run build` runs it before it compiles). It writes
   `src/shipped.ts`, the scripts and use texts as string constants (`npm run library:generate`), then
   `src/shippedPieces.ts`, each script's header and finished texts: the server picks those and reads
   no header. Commit both with the sources: a test fails when either differs from them.

What a script does is its author's responsibility: the server runs it as written.

## Accepting a script

A shipped script works correctly first, and is efficient and economical after that, never at the
cost of correctness: it gives the right and complete answer on a real system and says first what
it could not read; then it reads by the fewest and cheapest requests the server serves, and it
costs the model fewer tokens and turns than the tool calls it replaces. A script that answers
wrongly or leaves out without saying so fails, whatever it saves. A review accepts a script only when all
three conditions below hold; a script that fails one is reworked or removed, whatever else its
review found:

1. **It ran on a real system.** A live test runs the script on an on-premise system through the
   server, on objects that system has, and asserts its answer; for a workaround script, every
   route the test system serves. Unit tests with answers the test supplies do not count. The
   test asserts the route each case was read by, not only the data: with the routes opened one
   at a time and together, and on a system where a route is not served (a release without the
   SQL read or without class runs), that the script took the next route or named the case
   unread. The route never changes the answer: every route that serves a case, run alone, gives
   the same data for it, field for field — a route that gives less or other data is a defect of
   that route, fixed there. A check of its own, not written with the script, reads each script's `@route` and,
   with every route open, asserts the calls follow that order and no later route reads what an
   earlier one gave.
2. **It takes the cheapest way the server serves.** A script that does what one or two tool calls
   do is not shipped: the model makes those calls itself. One exception (owner, 2026-12-30):
   `activate-inactive-parts` is a list and one activation, shipped because the model must
   pick an object's parts out of the list by rules the script knows, and one forgotten
   leaves the object half active. Its routes go in this order, each
   taken only for what the ones before it cannot give, and only where the server serves it:
   1. **ADT**: the server's own tools;
   2. **tables**: the dictionary or database tables, by the SQL read (`--enable-data-tools`);
   3. **a function module over RFC**: a module on the RFC destination's allow list;
   4. **a temporary class**: the last route, only where the configuration enables temporary
      objects (`--allow-workaround`), for what nothing before it gives.

   A route is chosen per case of the request, not for the whole request: what an earlier route
   gives is read by it, and only the rest goes on to a later one.
3. **The model gets a short answer.** The script does the work on the server and returns what
   the task needs, small and structured. A script does not decide where its answer goes and
   writes no resource for it: it hands the answer to the run's answer handler, as it calls tools
   through `mcp.call`, telling apart the summary (what the task needs) from the data. The handler
   measures the answer against the threshold the server's configuration sets: below it, the
   answer goes to the model whole; above it, the summary goes to the model and the data into
   session resources, named in the summary. The same handler serves the scripts a model writes.
   A script stores a resource itself only for what another script reads next. The review states,
   from a live run, the size of the answer and the calls the model makes after it.

## Requirements

Node 22 or later. `@mcp-abap-adt/lib` is a peer dependency: the provider contract and the view are
lib's.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

# Guides and the script library — design (26.6.0)

## Why

On tiny the model works only through scripts and resources. Everywhere else scripts are the cheaper way, because a
deterministic pipeline saves model turns and context. Trial runs showed three things:

- the model reaches for scripts only when it knows what they can call;
- the model uses library scripts and trusts script results only when a hint tells it they come from the same MCP;
- the model needs to see what a resource holds before it reads it.

This task gives the model, on our servers and on any embedder's server, three things:

- **guides:** what it may call and how;
- **a library of ready scripts:** runnable by URI, so the code never enters the model's context;
- **a way to find both:** server instructions, a resource search, and native MCP resources.

## Goals

- Two new packages in this repository, released with the rest (lockstep version, `@mcp-abap-adt/lib` as a peer):
  - `@mcp-abap-adt/guides`;
  - `@mcp-abap-adt/script-library`.

  Our binaries register both by default. An embedder registers them on its own server with one call each.
- Guides are **dynamic**. A guide names exactly the tools the consumer may use, directly or from scripts, as decided
  by the same access decision the dispatcher enforces (`toolAccess`).
  - On tiny, guides follow the script view (the model's own tools are the fixed ceiling).
  - Elsewhere, guides follow what the model or scripts may call.

  A denied tool is neither callable nor described.
- A library of scripts written for the server's set:
  - compact servers get scripts that call compact (`Handler*`) tools;
  - every other set, tiny included, gets core scripts.

  A script whose calls the script view does not allow is left out of its group's description.
- The model discovers all of it without reading code. It has four ways in:
  - `instructions` at initialize;
  - `ListResources` with a `query`;
  - native MCP `resources/list` / `resources/read`;
  - a tool-search index resource.
- Prompts on tiny, written for scripts.

## Non-goals

- Script signatures. That is a research question, not committed to 26.6.0.
- An RFC function-module tool, or scripts for what ADT cannot do.
- Annotations on other tools (after 26.6.0).
- More than the three analytics scripts in the first library release; other groups (support, development) start
  empty and grow by contributor PRs.
- Changing the tools themselves.

## Anti-goals

- A guide that names a tool this server does not serve, or that its consumer may not call.
- Library code or guide texts pushed into the model's context unasked. The model reads a group description and
  runs a script by URI.
- A second access decision: guides and library filters never keep their own lists.

## Decided by the owner (2026-12-11 … 2026-12-13)

- **Approach A:**
  - lib gets a read-only resource-provider contract;
  - the content lives in the two packages;
  - the store, `ListResources` and the native MCP resources consult every registered provider.
- **Instructions:** sent at initialize. They say that guides and the library exist, that they are found through
  `ListResources`, and give the short script hint.
- **Native MCP resources** expose:
  - the guides and the script hint;
  - the library group descriptions and scripts;
  - the session's written resources;
  - the tool-search index (`tools/tool-search.json` keywords and texts, only the tools this server allows).
- **Resource search:** an optional `query` on `ListResources` matches words in the URI and the description, with no
  regex.
- **Library shape:**
  - each script is its own resource, holding its code; the model runs it, it does not read it;
  - each group has its own description resource (a new read-only kind `catalog`), listing for each script its URI,
    purpose, args, result and calls;
  - `ListResources` lists the group descriptions, not every script;
  - the group description is generated from the scripts' file headers, and a test checks every header is complete.
- **Script sets:** a script declares its set (core or compact); a server offers only the scripts of its set; tiny
  takes core. The library ships core and compact versions in 26.6.0.
- **The library can be hidden.** It is shown by default; an operator switch hides it.
- **Guides by object class**, each a short handwritten text plus the generated tool list. The classes are listed
  in §3.
- **The analytics core is three scripts:** the corpus, the dependency (object) graph, and the call graph. They are
  taken from earlier experimental scripts, analysed and improved, not copied.
  - Resources follow the analysis granularity: one resource per unit and level. Its description is
    `<TYPE> <OBJECT> / <level> <PART>: <what>`, and resources carry a description, no name.
  - There is always also the full code of each unit an analysis reads: the whole method, event block or procedure.
  - The graphs are their own resources: `<corpus> / dependency graph` and `<corpus> / call graph`.
  - Dynamic calls are not in the graph. A script detects the constructs that signal one and lists the candidates
    as a resource. This detection uses a regex pattern check, an owner-granted exception (2026-12-12), the only
    regex allowed.
- **The analytics group's description is written for use:**
  - what each script answers and when to reach for it;
  - its args, with an example `RunScript({ script_uri, args })`;
  - what it returns and where large results land;
  - how the scripts combine.

  The same text goes into a user doc.
- **The script hint** is the owner-approved text (2026-12-11), served as
  `mcp-abap://guide/scripts`. It is dynamic per server:
  - it names `WriteScript`, the run tools and the session-key bound N only where they exist;
  - it is updated for what a script may now call: `RunScript` sub-runs and the debugger.
- **Tiny lists prompts written for scripts:** each one tells the model to pick a library script or write one, never
  to call a tool directly.
- **Release gates:**
  - each library script, run by its URI with real args on the on-premise test system, gives the documented result;
  - the guides, the hint and the library are checked with an LLM by the owner, outside the repository.
- **Script errors are the script author's responsibility.** A library script does what its header says; the server
  does not guard against its mistakes.

## Design

### 1. lib: resource providers

- **A contract `ResourceProvider` (read-only)** has two methods:
  - `list(view)` returns entries `{ uri, kind, description, bytes }`;
  - `read(uri, view)` returns `{ entry, mime_type, text }` or "not available".
- **`view` is what the provider needs to decide** what this server and this caller may see:
  - the server's tool set kind (core or compact);
  - the access decision (`toolAccess`, both the model's view and the script view);
  - the session-key bound;
  - the presence of `WriteScript`.

  It is typed. Providers do not read the environment. The system kind is not in it (my call): it belongs to
  each connection and is unknown when `instructions` are built. Where a tool works only on premise or only in the
  cloud, the guide's handwritten text says so.
- **Registration:** lib's server options take `resourceProviders?: readonly ResourceProvider[]`, and the store
  consults them after its own resources.
  - A provider's URIs live under its own prefix: `mcp-abap://guide/…` and `mcp-abap://library/…`.
  - Writing or discarding a provider URI is refused, as for an operator script.
- **New kind `catalog`**, read-only. A provider resource of kind `script` is runnable by `RunScript` /
  `HandlerScriptRun` with `script_uri`, like an operator script.
- The `HandlerExporter` path takes the same option, so an embedder of the exporter serves guides and the library
  too.
- **An embedder with its own `McpServer`** (my call) gets three exported functions from lib:
  - `instructionsFor(view)`, the text the embedder passes to its own server's constructor;
  - `registerNativeResources(server, store, view)`, which adds `resources/list` and `resources/read`;
  - the `resourceProviders` option on the exporter, for the tools.

  `BaseMcpServer` does all three itself.
- **What a provider hides, it does not serve** (my call, from the anti-goal). A script left out of its group's
  description, or the whole library under the switch, answers "not available" to `ReadResource` and to `RunScript`
  / `HandlerScriptRun` with its `script_uri`. A guide with no tool allowed is the same. A nested `RunScript` with a
  provider `script_uri` follows the existing rule: it needs `ReadResource` in the script view.

### 2. ListResources `query`; WriteResource answer

- **`query?: string`** on `ListResources` (and its compact form):
  - the query is split on whitespace;
  - an entry matches when every word occurs, case-insensitively, in its URI or its description;
  - no regex;
  - without `query`, the listing is as today plus the providers' entries.
- **The library listing:** `ListResources` lists the group descriptions (`catalog`), not the scripts. A script
  appears only in its group's description.

### 3. Guides package (`@mcp-abap-adt/guides`)

- **`mcp-abap://guide/index`** lists the guides this server serves: URI and one line per guide.
- **Two structures, by the server's set** (owner, 2026-12-13): core and tiny guides are by object class; compact
  guides are by operation, because one compact tool serves every object type through its arguments.
- **Core and tiny: `mcp-abap://guide/<class>`**, one per object class:
  - `class-interface`;
  - `program-include`;
  - `function`;
  - `cds`;
  - `ddic` (table, structure, domain, data element);
  - `rap` (BDEF, SRVD, SRVB);
  - `package`;
  - `transport`;
  - `search`;
  - `debugger`;
  - `runtime-trace`;
  - `scripts-resources`.
- **Compact: `mcp-abap://guide/<operation>`**, one per operation:
  - `read` (`HandlerGet`, `HandlerGetPartial`, `HandlerGetData`);
  - `change` (`HandlerLock` → `HandlerUpdate` / `HandlerUpdatePartial` → `HandlerActivate` → `HandlerUnlock`);
  - `create-delete` (`HandlerCreate`, `HandlerDelete`, `HandlerDeletionCheck`);
  - `check-test` (`HandlerCheckRun`, `HandlerValidate`, the unit-test and CDS unit-test tools);
  - `search` (`HandlerSystem` with its `search_object`, `search_source` and `where_used` actions);
  - `transport` (the `HandlerTransport*` tools);
  - `debugger` (the `HandlerDebug*` tools);
  - `runtime-trace` (the `HandlerProfile*` and `HandlerDump*` tools);
  - `scripts-resources`.

  Each compact guide holds:
  - the operation's order of steps and pitfalls;
  - for each tool, the `object_type` and `action` values this server allows (`toolAccess.may` with the value),
    with an example of the arguments;
  - a short table of what is particular to an object class in that operation: what to read in parts, what to
    activate together.
- **Each guide** is a short handwritten text followed by the generated list of tools.
  - The handwritten text covers the order of steps (lock, update, activate, unlock), what to read in parts, and the
    usual pitfalls.
  - Each tool in the list carries its name, one line on what it is for and, for a tool reached only from scripts,
    how to call it: `mcp.call(name, args)` with its argument summary from the input schema.
  - The list is computed at read time from `view`. A guide with no tool allowed is not served.
- **`mcp-abap://guide/scripts`** is the script hint (§Decided), dynamic per server. On compact it names
  `HandlerScriptRun` / `HandlerScriptRuns` and shows `mcp.call('HandlerGet', { object_type, … })`; on core and
  tiny, the core names.
- **`mcp-abap://guide/tool-search`** is the tool-search index for the tools this server allows: name, keywords,
  semantic text.
- **Which tool belongs to which guide** is a table in the package, one for core (by class) and one for compact
  (by operation), keyed by tool name. A core tool may belong to several classes (my call). A guide is served when
  at least one tool, or on compact one allowed value of a tool, is allowed. A test checks two things:
  - every tool the guide names exists in the registry of every set;
  - every tool of every set is in some class, so none goes unguided. The resource tools and run tools belong to
    `scripts-resources`.
- **The handwritten texts** are drafted by the implementer and shown to the owner for approval before the
  plan's last task.

### 4. Script library package (`@mcp-abap-adt/script-library`)

- **Layout:** `scripts/<group>/<set>/<name>.js`, with groups `analytics` (three scripts), `support` and
  `development` (empty), and sets `core` and `compact`.
- **URIs:**
  - `mcp-abap://library/<group>` is the group description, kind `catalog`;
  - `mcp-abap://library/<group>/<name>.js` is the script, kind `script`. It resolves to the server's set, so the
    model sees one URI per script.
- **The header**, a leading comment block read by plain code (no regex):
  - `@summary`;
  - `@arg <name> <type> <description>`, one per arg;
  - `@returns`;
  - `@calls <tool>`, one per tool it calls;
  - `@set core|compact`;
  - `@group`.

  A test checks:
  - every script has a complete header;
  - its `@calls` match the tools its code calls, which a test with a fake `mcp.call` records;
  - core and compact versions exist for each script.
- **The group description** is generated from the headers and the group's handwritten use text (§Decided). It is
  filtered by `view`: a script whose `@calls` the script view does not allow is omitted.
- **Compact coverage:** compact has `HandlerGet`, `HandlerGetPartial`, and `HandlerSystem` (`search_object`,
  `search_source`, `where_used`). If a
  call of a core script has no compact equivalent, the implementer stops and brings it to the owner. The plan does
  not ship a reduced compact version silently (my call).
- **The three analytics scripts.** Each is self-contained: the shared resource helper of the earlier scripts is inlined, and a
  script is run alone.
  - **corpus:** discovers and reads the objects of a scope (package, object list), with partial reads. It writes a
    resource per unit and level with the description format above, the full code of each unit, a corpus index
    listing every resource, and the dynamic-call candidates.
  - **dependency graph:** built from a corpus. It writes `<corpus> / dependency graph`.
  - **call graph:** built from a corpus. It writes `<corpus> / call graph`.
  - Each script runs independent calls in parallel on session keys, and returns resource URIs, not data. The script
    cannot see the server's session-key bound, so each takes an arg `parallel` (default 1), the number of session
    keys it uses (my call); the catalog example passes the bound the scripts guide names.
  - No names of a real system appear in scripts, tests or docs.
- **Hiding the library:** the operator switch `--script-library` / `MCP_SCRIPT_LIBRARY` / YAML `script-library.enabled`
  on our binaries. Default on; `off` / `false` hides it. An embedder that does not want the library does not
  register its provider (my call: no lib option is needed for it).

### 5. Instructions and native resources

- **`instructions`** go into the initialize result (the SDK's `ServerOptions.instructions`, fixed when the server is
  constructed). They are built from the server's set kind (core or compact names) and the providers registered,
  not from the access view, which exists only after registration (my call); what a server actually offers the
  model reads in the guides:
  - a few lines saying the guides and the library exist and how to find them (`ListResources`, `query`,
    `mcp-abap://guide/index`);
  - the script hint's short form.

  No tool list.
- **Native resources:** the server registers `resources/list` and `resources/read`. They return the same entries as
  `ListResources` / `ReadResource`: provider entries, and the session's written resources on stdio. Over Streamable
  HTTP (and SSE) a session is named only by its `state_handle` (the owner's rule: state behind explicit handles),
  which a native request cannot carry, so there native resources serve the provider entries only (my call). Session
  resources stay reachable through `ListResources` with the handle. A library script is readable natively by its
  URI, though not listed.
  - No subscription.
  - `resources/list` is not paged beyond what the store returns.

### 6. Tiny prompts

Tiny gets prompts written for scripts: analyse an object, the where-used impact, and change and activate an object.
Each one tells the model to read `mcp-abap://guide/scripts` and the library description, run a fitting library
script by URI or write one, and pass data through resources. The other binaries keep their prompts.


### 7. The guidance structure, revised (owner, 2026-12-13, after Task 6)

This replaces the object-class / operation split of §3 and the tiny prompts of §6. Everything is grouped, and no
text says the same thing twice.

1. **Tool hints, grouped by object class**, the same groups on core, tiny and compact: `mcp-abap://guide/tools/<group>`.
   - The groups: `class-interface`, `program-include`, `function`, `cds`, `ddic`, `rap`, `package`, `transport`,
     `search`, `debugger`, `runtime-trace`, `scripts-resources`.
   - Each says how to work with that group's tools.
   - On compact, a group lists the `Handler*` tools with that group's `object_type` values. The operation guides go.
2. **Use cases, grouped like the library**: `mcp-abap://guide/usecase/<group>/<name>`. Each is ready advice for a
   typical task: which library script to start with, how to compose scripts, what to read next with which tools,
   how to shape the answer.
   - `analytics`: report explanation, `change-impact`, `where-used`.
   - `development`: `change-activate`, `create-rap`, code execution.
   - `support`: `debug`, short-dump analysis, `trace-profile`.
   - A use case links to the tool hints and workaround guides it needs; it does not repeat them.
   - The report explanation use case is written in general terms, with nothing of any one task. The owner's comparison
     task must not be answered by it.
3. **Guides: hard points and workarounds**: `mcp-abap://guide/workaround/<name>`. These cover what ADT does not
   offer directly but a script can do:
   - run a sequence of FMs, reports or classes;
   - create a helper class, run it and read its output;
   - edit text elements;
   - analyse customizing (SPRO);
   - read logs.

   Before writing one, the builder checks the handler code. Where a tool already covers it (e.g. dumps through the
   dump tools, program text elements partly), there is no workaround guide, only a hint. Each workaround is
   verified on the on-premise test system with the test user before it ships.
4. **The script library** uses the same groups. Today `analytics` is filled; `development` and `support` start empty.
- **The tiny prompts go** (owner): all recommendations live in the hints and guides. Tiny lists no MCP prompts
  again.
- **The index** (`mcp-abap://guide/index`) lists the groups of each layer, so an agent finds the use case nearest its
  task.
- Every list of tools and scripts is computed from what this server serves, as before.

## Tests

- **Unit:**
  - the provider contract;
  - the `query` matching: words, case, URI and description, no match;
  - provider URIs refused for write and discard;
  - a provider `script` runnable by `script_uri`;
  - guides filtered by deny, allow and script-only on each set kind, tiny included;
  - every named tool exists;
  - every tool has a class;
  - headers complete, and `@calls` equal to the calls recorded with a fake `mcp.call`;
  - a script with a denied call omitted from its group;
  - the library switch;
  - `instructions` present and dynamic;
  - native `resources/list` and `resources/read` equal to `ListResources` and `ReadResource`;
  - tiny's prompts.
- **Live** (on premise, test user, through the MCP endpoint handlers): each analytics script, core on the core
  server and compact on the compact server, run by URI with real args, gives the documented resources.
- **LLM check:** the owner runs his own comparison with an LLM outside the repository; it is not part of the
  repository's tests or docs.

## Docs

- `docs/user-guide/`: guides and library (what they are, how the model finds them, the switch), and the analytics
  use text.
- `ACCESS_RESTRICTIONS.md`: guides follow the access decision.
- `SCRIPT_RUNS.md`: library scripts by URI.
- The config references.
- The embedder's guide: registering the two packages.
- Each package's README.
- CHANGELOG.

## Left to the builder

- Each library script's exact args and the corpus scope options.
- The guide classes' handwritten texts, for the owner's approval.
- The argument-summary format in a guide.
- The exact wording of the instructions, within the hint as approved.
- File names inside the packages.

# MCP Prompts - MCP ABAP ADT Server

Generated from the prompts every binary lists (`tests/fixtures/tools/listed-prompts.json`, by `npm run docs:tools`), not from docs.

## What a prompt is

A prompt is a ready-made request the MCP client offers the user. Claude Code, in [its own words](https://code.claude.com/docs/en/mcp.md#use-mcp-prompts-as-commands), "lists each MCP prompt as `/servername:promptname (MCP)`. Typing `/mcp__servername__promptname` also runs it." For a server named `abap`, `get` is listed as `/abap:get (MCP)`, and `/mcp__abap__get class ZCL_DEMO` runs it. Other clients show prompts in their own pickers. The server answers with an instruction that names the tools to call, in order, with the arguments filled from the values the user gave. The model follows the instruction with the tools the same binary serves.

Nine operation prompts: `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`, `transport`. They are listed only with `--tool-prompts=on` (`MCP_TOOL_PROMPTS=true`, YAML `tool-prompts.enabled: true`; lib: `BaseMcpServer`'s `toolPrompts: true`): off by default since 26.6.0, a binary lists only the prompts that run a script or are tailored to a use case — the prompt catalog — and `prompts/get` answers an operation prompt as an unknown prompt. The listings below show them as `--tool-prompts=on` lists them. The object prompts take `object_type` and `name` (a function module also takes `function_group`, except in `unit_test`, whose run names the module alone and covers the ABAP Unit tests of its whole function group); `object_type`, `transport`'s `action` and `where_used`'s `container` complete in lower case and are accepted in any case. Each binary lists the prompts its tools serve, and the `object_type` values its tools serve on the system kind. The guides' prompt catalog follows them ([The prompt catalog](#the-prompt-catalog)).

## Autocompletion

A client that supports MCP completion (`completion/complete`) completes a prompt's closed arguments with exactly what this binary serves, matching what the user typed without regard to case:

- `object_type` (every object prompt, `unit_test`, `where_used`): the values this binary's tools serve on the system kind, after applying the tool policy, in lower case.
- `transport` `action`: the actions this binary serves.
- `transport` `object_type`: the transport object types, when the action given takes one (or no action is given yet).
- `where_used` `container`: the values the where-used tool lists, while the `object_type` given so far is `text_elements` or none is given yet.
- `unit_test` `include_subpackages`: `true`, `false`.
- `client` (every scripts prompt of the catalog, and its four analytics tools prompts): `claude`, `codex`, `antigravity`, `other`.

A client without completion reads the same values in the argument's description: each closed argument's description is a short sentence followed by exactly the values its completion offers, from the one list both are built from, e.g. `What to do with transport requests: create, create_task, list, …`. The `transport` `object_type` description names the actions that read it. A prompt's own description states what it does; the tools it asks the model to call are named in its instruction and on the tool pages.

The lists per binary and kind below are these completions.

## Refusal

`object_type` (every object prompt, `unit_test`, `where_used`) and the `transport` `action` are optional, so a client that checks required arguments itself (Claude Code's slash command, whose hint shows argument names only) still sends the call. When every other required argument is given (`name` on the object prompts, `unit_test` and `where_used`), a `prompts/get` without one, or with a value the binary does not serve (unknown, not served on the system kind, or denied), is answered with no error and no call: one line naming the argument and listing the values it takes — the same list as its completion and its description — and telling the model to ask the user, e.g. `No action was given. The transport prompt takes: create, create_task, list, get, objects, log, add_object, remove_object, move_objects, sort_compress. Ask the user which one they want, then call it again.` or `The object_type "<value>" is not served by this server. The <prompt> prompt takes: <list>. Ask the user which one they want, then call it again.`

Every other refusal is the protocol's invalid-params error, with no instruction. A required argument that is absent (`name` included, so `get` with `{}` or with only an unserved `object_type`) is refused by the MCP SDK's argument check before the prompt runs; one that is blank: `<prompt>: <argument> is required.` A `transport` `object_type` the transport object types do not hold: `transport: object_type "<value>" is not served by this server; it serves <list>.` A `function_group` given for an `object_type` whose steps read none: `<prompt>: function_group is read with object_type function_module only.`.

A prompt lists only the `object_type` values supported by tools available under the [tool policy](ACCESS_RESTRICTIONS.md). A prompt with no supported values is omitted.

## `choose-profile`

New in 26.6.0. No argument. Listed only where [`UseProfile`](ACCESS_RESTRICTIONS.md#switching-the-profile-at-run-time-useprofile)
is served. Its text lists exactly the profiles `UseProfile` takes on this start — the ones the restrictions allow,
whatever the start profile —, by group (`analytics`, `development`, `support`, `workaround`, and the config file's
own as "this server's configuration"), each with its guide page's one-line purpose, and the profile served at the
start. It tells the agent to work from the conversation: no task yet → ask which group fits, then offer that group's
profiles; a task already given → pick the group itself and offer the two or three profiles that fit best, each with
one line on why; every offer ends with "something else — describe it, or let's discuss"; it switches with `UseProfile` only after the user
chose. Its last line says what to do when the client did not reload its tools after the switch: call them inside a
script with `mcp.call` (only where the model is served the run tool), or start the server with `--profile <name>`;
and that `FindTool` follows the switch.

## The prompt catalog

Beside the operation prompts, the guides provider offers a prompt per use case of the guides (`mcp-abap://guide/usecase/<group>/<name>`) and per workaround (`mcp-abap://guide/workaround/<name>`), each a simple way to start that process, in two subgroups. Without the guides (`--guides off`, a plain registration, an embedder without the guides provider) no catalog prompt is listed: the operation prompts alone with `--tool-prompts=on`, else none (and no `prompts` capability is declared).

- **Tools** — `<group>-<page>` (`analytics-change-impact`, `support-dump-analysis`, `workaround-logs`): the page's steps the model takes with the tools it calls itself, every tool named one the model is served (a tool only scripts may call is left out, and so is a step that needs one) and no script at all — a step the page words as work inside a script (`In one script: …`) is left out; listed only where one of its steps can be taken. Listed on core and compact, not on tiny (whose model calls no such tool). Its arguments are the subject the page starts from, in its own words. The four analytics ones (`analytics-explain-report`, `analytics-change-impact`, `analytics-find-usages`, `analytics-document-development`) read a corpus and take `client` first (required, the same four values): for `codex` and `antigravity` their text adds a subagent route — the main agent determines the corpus (which objects), hands the reading of its object groups to subagents (Codex's subagents, Antigravity's `invoke_subagent`) that work in the same session (through the same server connection on stdio; handed the long session's `state_handle` over Streamable HTTP), each returning its findings with the exact evidence lines (object, line, a short excerpt), never a retelling, and composes the report from those, reading more only for a gap; for `claude` and `other` the text is the same without it.
- **Scripts** — `<group>-<page>-script` (`analytics-change-impact-script`, `workaround-logs-script`): the script route alone: one run of the page's library script, by its URI (`RunScript`, compact `HandlerScriptRun`), what the run does, what follows it (the analytics use cases: the excerpt script on the corpus index the run answered) and the read notes — never the page's own steps, which the script takes. On tiny, whose model calls no ABAP tool, the page's steps that need a tool are kept, worded as calls inside a script of the model's own, where a script may call that tool. The four analytics use cases run their composing script (`explain-report.js`, `change-impact.js`, `find-usages.js`, `document-development.js`) and are listed only where a script may run a script; the workarounds with a script run it. Beside them, the seven per-script prompts `analytics-<script>`, one run of each analytics script. Listed on core, compact and tiny, where the model can run a script by its URI and code runs on the system (not on `legacy`, where nothing runs code through ADT: no scripts prompt and no library script is listed there).

Nothing switched off is shown: a prompt is listed only where what it needs is served — its tools after the [tool policy](ACCESS_RESTRICTIONS.md), its script (`--script-library`), the system kind (the workarounds that call function modules checked on premise only are not listed on `cloud` or with no kind stated). A scripts prompt's arguments are `client` first (so a client passing arguments by position reaches it), then its script's `@input` members, the required ones before the optional ones (an argument whose type is not a string is written as JSON, e.g. `["ZCL_A","ZCL_B"]`; one that is not JSON is refused `<prompt>: <argument> is written as JSON.`). Every text asks the model to say why it takes each step. A long run is launched as the client runs one ([Long script runs](CLIENT_CONFIGURATION.md#long-script-runs)); `client` picks that paragraph, and the four texts of a prompt differ in it alone; after the run, whoever needs what it stored reads it from the run's index with `ListResources` and `ReadResource`, so a scripts prompt is listed only where the model calls both. A subagent calls from the main agent's session: on stdio through the same server connection; over Streamable HTTP it is handed the long session's `state_handle` (or the `x-mcp-state-handle` header), so the run and the resources it stores live in that session. The four `client` values:

- `claude`: the run call is made once; where Claude Code asks for background tasks it comes back as an MCP task the client follows, and the model reads what the run stored and reports when the task completes.
- `codex`: the run call is handed to a subagent, which makes the one waiting call, does the reading it was asked to do and returns the run's answer as it came (the index URI, each stored resource with its URI and one-line description, `next`), and the model goes on; Codex needs `[agents] enabled = true` and the server's `tool_timeout_sec` above the run time.
- `antigravity`: the run call is handed to a subagent (`invoke_subagent`), which makes the one waiting call, does the reading it was asked to do and returns the run's answer as it came (the index URI, each stored resource with its URI and one-line description, `next`); the server's `timeoutSeconds` must be above the run time.
- `other`: the run call is one waiting call, bounded by the client's per-tool time limit; work that may take longer is split into smaller runs that each fit.

Any other value is refused `<prompt>: client is one of claude, codex, antigravity, other.`

### Tools prompts

#### `analytics-explain-report`

Explain a program, or a set of objects: its purpose, inputs, flow, data and output. Step by step, with this server's tools.

- `client` (required): The MCP client that runs the prompt, which decides whether the reading is handed to subagents: claude, codex, antigravity, other.
- `program` (required): The program (a report) to explain, by its name; or a set of objects, by their types and names.

#### `analytics-change-impact`

What a change to an object would touch: its users, what breaks, what to test and activate together. Step by step, with this server's tools.

- `client` (required): The MCP client that runs the prompt, which decides whether the reading is handed to subagents: claude, codex, antigravity, other.
- `object` (required): The object that is to change, by its name.
- `object_type` (required): Its type: class, interface, program, function module, table, data element, CDS view, …

#### `analytics-find-usages`

Where an object, or one part of it, is used, grouped so a long list stays readable. Step by step, with this server's tools.

- `client` (required): The MCP client that runs the prompt, which decides whether the reading is handed to subagents: claude, codex, antigravity, other.
- `object` (required): The object whose uses are listed, by its name.
- `object_type` (required): Its type: class, interface, program, function module, table, data element, CDS view, …
- `part`: One method or routine of the object, where only the units that call it are wanted.

#### `analytics-document-development`

Document a development, a transport or a package: what each object does, how they call and use each other, with the lines that show it. Step by step, with this server's tools.

- `client` (required): The MCP client that runs the prompt, which decides whether the reading is handed to subagents: claude, codex, antigravity, other.
- `package`: The package whose objects are documented; give this or transport.
- `transport`: The transport request whose objects are documented; give this or package.

#### `development-change-activate`

Change an object safely: read what changes, write it, check, activate, test. Step by step, with this server's tools.

- `object` (required): The object to change, by its type and name, and the change to make.

#### `development-create-rap`

Create a RAP business object end to end: table, CDS views, behavior, service definition and binding, published. Step by step, with this server's tools.

- `business_object` (required): The business object to create: its name and the data it holds.

#### `development-run-class-or-fm`

Run code on the system and read its result: a class, a report, a function module. Step by step, with this server's tools.

- `object` (required): The class, report or function module to run, by its name, with the inputs it takes.

#### `support-debug`

Stop in running code and inspect it: breakpoints, listen, run, stack, variables. Step by step, with this server's tools.

- `object` (required): The code to stop in: the object, and the behavior to inspect there.

#### `support-dump-analysis`

Analyse a short dump: the exception, the failing line, the values, the cause and a fix. Step by step, with this server's tools.

- `dump` (required): The short dump to analyse: its id, or the user, the time or the program to find it by in the dump list.

#### `support-trace-profile`

Profile a run: trace it, read the hit list, find the hot spots and their database accesses. Step by step, with this server's tools.

- `object` (required): The class or report whose run is profiled, by its name.

#### `workaround-helper-class`

Run ABAP no tool runs (a function module, a report with selection values): create a helper class, run it, read its output. Step by step, with this server's tools.

- `task` (required): What the helper class runs: the function module or report, with its inputs.

#### `workaround-run-sequence`

Run a sequence of function modules, reports or classes, with or without shared state between the steps. Step by step, with this server's tools.

- `steps` (required): The function modules, reports or classes to run, in order, and whether they share state.

#### `workaround-customizing`

Customizing whose value standard logic computes (number range levels, the factory calendar, conversions): call the function module from a helper class. Step by step, with this server's tools.

- `value` (required): The value to compute: the levels of a number range object, a factory calendar date, or an amount in another currency.

#### `workaround-logs`

Read the logs no tool reads: application log messages (SLG1) and background job logs (SM37), through a helper class. Step by step, with this server's tools.

- `log` (required): The log to read: an application log (its object, subobject, external number, date or user, or its log numbers) or a background job (its name).

#### `workaround-texts`

Read the long texts no tool reads: object documentation and message long texts (SE61), and SAPscript texts (SO10 and the long texts of documents), through a helper class. Step by step, with this server's tools.

- `text` (required): The text to read: a document (its class and object), a message long text (its message class and number) or a SAPscript text (its object, name, ID and language).

#### `workaround-field-catalog`

Read what the resolved field list of a table or structure does not state (offsets, domains, check tables, labels, fixed values) with DDIF_FIELDINFO_GET, through a helper class. Step by step, with this server's tools.

- `object` (required): The table, structure or database view whose field catalog is read.

#### `workaround-transport-keys`

Read the table keys of a transport request and its tasks (which entries of a table or customizing object it carries), which the transport tools name but do not read. Step by step, with this server's tools.

- `transport` (required): The transport request (or task) whose table keys are read.

#### `workaround-version-history`

Read the versions of an object whose history ADT does not serve (a package, a view, a message class, text elements, an enhancement other than a source code plugin, an older version of a class enhancement; a data element or a domain where the version tools do not list it) with the version function modules, through a helper class. Step by step, with this server's tools.

- `object` (required): The object whose version history is read: its name and its type.

#### `workaround-class-enhancement`

Read the code of a class enhancement (an enhancement implementation of a class), or of each active one of a class, which ADT does not serve: its includes read through a helper class. Step by step, with this server's tools.

- `object` (required): The class enhancement to read, by its name; or the class whose active class enhancements are read.

### Scripts prompts

#### `analytics-explain-report-script`

Explain a program, or a set of objects: its purpose, inputs, flow, data and output. One run of the library script explain-report.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `root` (required): With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (function modules with their group, PERFORM … IN PROGRAM, SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step only, its outline alone, and not followed. A standard root (no namespace) has no development of its own unless packages, namespace or development say otherwise: the walk reads the root, its logical database and what the root calls, each whole; what the logical database calls is one step outside, as outlines; what the called objects call is not read.

#### `analytics-change-impact-script`

What a change to an object would touch: its users, what breaks, what to test and activate together. One run of the library script change-impact.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `root` (required): With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (function modules with their group, PERFORM … IN PROGRAM, SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step only, its outline alone, and not followed. A standard root (no namespace) has no development of its own unless packages, namespace or development say otherwise: the walk reads the root, its logical database and what the root calls, each whole; what the logical database calls is one step outside, as outlines; what the called objects call is not read.
- `depth`: At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed).

#### `analytics-find-usages-script`

Where an object, or one part of it, is used, grouped so a long list stays readable. One run of the library script find-usages.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `targets` (required): With targets: the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search).

#### `analytics-document-development-script`

Document a development, a transport or a package: what each object does, how they call and use each other, with the lines that show it. One run of the library script document-development.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `packages` (required): The development's packages, each with its subpackages.
- `transports`: The development's transport requests; none by default: give them to take in the standard sources the development modifies, which are counted only by a mark of one of its requests.

#### `support-script-generation-script`

Write and run a script of your own where no library script does the work: reuse the library, read in parallel, store the results in resources. Scripts of your own, run with this server's run tool.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `task` (required): What the script is to do: the objects it reads, what it works out, what it returns.

#### `workaround-logs-script`

Read the logs no tool reads: application log messages (SLG1) and background job logs (SM37), through a helper class. One run of the library script read-application-logs.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `lognumbers`: The log numbers, as SLG1 shows them (leading zeros may be left out).
- `object`: The log object.
- `subobject`: The log subobject, or a pattern with *.
- `external_id`: The external number, or a pattern with *.
- `from`: The earliest log date, YYYY-MM-DD.
- `to`: The latest log date, YYYY-MM-DD.
- `user`: The user who wrote the log.
- `language`: The one-letter SAP language key of the message texts (default the logon language).
- `package`: The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package).
- `transport`: The transport request for a package that is not local.

#### `workaround-texts-script`

Read the long texts no tool reads: object documentation and message long texts (SE61), and SAPscript texts (SO10 and the long texts of documents), through a helper class. One run of the library script read-documentation.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `documents`: The documents, each { id, object, language?, type? }: id the document class (DE data element, FU function module, CL class, NA message long text, …), object its name as SE61 keeps it, language a one-letter SAP language key (else the top-level language), type E or T (else any).
- `messages`: Message long texts, each { class, number, language? }: the message class and the message number; read as the document NA <class><number>.
- `language`: The one-letter SAP language key of every document that names none.
- `package`: The package the helper class is created in, when one is needed (default $TMP; on a cloud system, which has no $TMP, your own package).
- `transport`: The transport request for a package that is not local.

#### `workaround-field-catalog-script`

Read what the resolved field list of a table or structure does not state (offsets, domains, check tables, labels, fixed values) with DDIF_FIELDINFO_GET, through a helper class. One run of the library script read-field-catalog.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `objects` (required): The tables, structures or database views.
- `language`: The one-letter SAP language key of the labels and fixed value texts (default the logon language).
- `package`: The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package).
- `transport`: The transport request for a package that is not local.

#### `workaround-transport-keys-script`

Read the table keys of a transport request and its tasks (which entries of a table or customizing object it carries), which the transport tools name but do not read. One run of the library script read-transport-keys.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `requests` (required): The transport requests or tasks.
- `package`: The package the helper class is created in, when one is needed (default $TMP; on a cloud system, which has no $TMP, your own package).
- `transport`: The transport request for a package that is not local.

#### `workaround-version-history-script`

Read the versions of an object whose history ADT does not serve (a package, a view, a message class, text elements, an enhancement other than a source code plugin, an older version of a class enhancement; a data element or a domain where the version tools do not list it) with the version function modules, through a helper class. One run of the library script read-version-history.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `name` (required): The object's name as the version directory (VRSD) keeps it: a program include padded with = as SAP pads it, a class enhancement by its own name.
- `type` (required): The version object type (VRSD-OBJTYPE): DTED data element, DOMD domain, DEVC package, VIED view, TABD table, MSAD message class, MESS message, ENHO enhancement implementation, REPS program or include source; DTEL, DOMA, VIEW, TABL and MSAG are taken for theirs.
- `version`: A version to read (0 or 'active': the active one): its code for REPS and ENHO, its definition as text for DTED and DOMD.
- `package`: The package the helper class is created in, when one is needed (default $TMP; on a cloud system, which has no $TMP, your own package).
- `transport`: The transport request for a package that is not local.

#### `workaround-class-enhancement-script`

Read the code of a class enhancement (an enhancement implementation of a class), or of each active one of a class, which ADT does not serve: its includes read through a helper class. One run of the library script read-class-enhancement.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `enhancement`: With enhancement: the class enhancement's name (an enhancement implementation of a class); all its includes are read.
- `class`: With class: the enhanced class; each of its active class enhancements is found and all its includes read.
- `package`: The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package).
- `transport`: The transport request for a package that is not local.

#### `analytics-corpus`

Reads ABAP code unit by unit — from a root object, a package, a transport, a list of objects or a development; stores it in session resources and returns the URIs of the index, its overview and the dynamic-call candidates.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `package`: With package: the package whose objects are read (the mode: give package, objects, transport, root or development).
- `objects`: With objects: the objects to read, each { type, name }: type CLAS, INTF, PROG or FUGR (or CLAS/OC, INTF/OI, PROG/P, FUGR/F).
- `transport`: With transport: a transport request (or task): its objects are the corpus — one development. An entry for a part of a class reads the class; one for a function module, its function group.
- `root`: With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (function modules with their group, PERFORM … IN PROGRAM, SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step only, its outline alone, and not followed. A standard root (no namespace) has no development of its own unless packages, namespace or development say otherwise: the walk reads the root, its logical database and what the root calls, each whole; what the logical database calls is one step outside, as outlines; what the called objects call is not read.
- `development`: With development: the URI of a development (development.js's development_uri, or a corpus index with one). Alone: its objects are the corpus, with its modifications and enhancements. With root: the development the walk stays in — or a scope (packages, transports, namespace) in its place. An object is inside when its package is in the hierarchy, or when it is in one of the requests and in the namespace.
- `packages`: With root and a scope: the development's packages, each with its subpackages (default the root's main package; none for a standard root).
- `transports`: With root and a scope: the development's transport requests (default those in the root's version history, where the set reads one).
- `namespace`: With root and a scope: the development's namespace (default the root's: /NS/, Z or Y; none for standard).
- `depth`: With root: at most this many hops of references (0 reads the root alone); absent, the walk goes on inside the development until it finds no new object (for a standard root: the root, its logical database and what the root calls, and what the logical database calls as outlines).
- `subpackages`: With package: read its subpackages' objects too (default false).
- `name`: The corpus's name, which starts the description of its index, candidates and graphs (default DEVC <package>, or the first object).

#### `analytics-impact`

Reverse dependency graph of a corpus or targets: what uses them, with call sites; stores it in a session resource, returns its URI.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index`: With index: the URI of a corpus index (index_uri): the classes, interfaces, programs and function groups' function modules of its development are the targets (a standard object it read only to explain them — called, or an outline one step outside — is not). Give this or targets.
- `targets`: With targets: the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search).
- `development`: The URI of the development the walk stays in (development.js's development_uri, or a corpus index with one); default the index's, else the one around the first target, from packages, transports and namespace — the scope, given in its place. A user inside it is followed to the closure; a user outside it is shown with its call site, and its own users are not searched.
- `packages`: With a scope: the development's packages, each with its subpackages (default the first target's main package; none for a standard target).
- `transports`: With a scope: the development's transport requests (default those in the first target's version history, where the set reads one).
- `namespace`: With a scope: the development's namespace (default the first target's).
- `depth`: At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed).

#### `analytics-development`

Computes a development (packages, namespace, transports, members) from a root or packages; stores it in a session resource, returns its URI.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `root`: With root: the object the development is around, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module); give this or packages.
- `packages`: With packages (or beside root): the development's packages, each with its subpackages (default the root's main package; none for a standard root: SAP's packages are no development).
- `transports`: The development's transport requests (default those in the root's version history, where the set reads one).
- `namespace`: The development's namespace (default the root's: /NS/, Z or Y; none for standard).
- `name`: The development's name, which starts its resource's description (default the root, else the first package).

#### `analytics-call-graph`

Builds the call graph of a corpus: which unit calls which; stores it in session resources and returns the URIs of the graph and its overview, with counts.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): The URI of the corpus index the corpus script answered (index_uri).
- `development`: The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark.

#### `analytics-dependency-graph`

Builds the dependency graph of a corpus: which object uses which; stores it in a session resource and returns its URI, with counts.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): The URI of the corpus index the corpus script answered (index_uri).
- `development`: The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark.

#### `analytics-excerpt`

Excerpts a corpus's stored code by unit, include, line range or text, from the stored resources alone; stores them in a session resource, returns its URI.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): The URI of the corpus index the corpus script answered (index_uri).
- `take` (required): What to take, each { unit, include, from, to, pattern }, all optional but one: unit, a unit's id as the corpus names it (`CLAS <class> / method <method>`); include, an include's name or URI; from and to, the first and last line — of the unit, or of the include; pattern, a text a line must hold, case ignored.
- `format`: How the excerpts resource is written: json (the default) or lines — plain text, each excerpt a line `# <unit>` and then one line per line taken, `<INCLUDE>:<line> <text>` (`+<unit line> <text>` where no include is known), the shortest form to read or quote.

#### `analytics-classes`

Reads classes, each structured; stores them in session resources and returns the URIs written, what each holds, and the next steps.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `classes` (required): The class names to read, as an array of names.
- `name`: The name of the set, which starts the description of its index (default CLAS <first class> and N more).

`prompts: false` on `BaseMcpServer` lists none; `registerAbapPrompts(server, registry)` adds the operation prompts to a plain registration ([HANDLER_EXPORTER.md](../architecture/HANDLER_EXPORTER.md)).

## On-premise system (`onprem`)

### `mcp-abap-adt`, `mcp-abap-adt-http`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `unit_test`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `function_module`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `development-change-activate` - 
- `development-create-rap` - 
- `development-run-class-or-fm` - 
- `support-debug` - 
- `support-dump-analysis` - 
- `support-trace-profile` - 
- `workaround-helper-class` - 
- `workaround-run-sequence` - 
- `workaround-customizing` - 
- `workaround-logs` - 
- `workaround-texts` - 
- `workaround-field-catalog` - 
- `workaround-transport-keys` - 
- `workaround-version-history` - 
- `workaround-class-enhancement` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-logs-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-texts-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-field-catalog-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-transport-keys-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-version-history-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-class-enhancement-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-ro`, `mcp-abap-adt-http-ro`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`, `log`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-dump-analysis` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact`, `mcp-abap-adt-compact-http`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `package`, `service_definition`, `service_binding`, `function_module`, `behavior_implementation`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `list`, `get`, `objects`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `development-change-activate` - 
- `development-create-rap` - 
- `development-run-class-or-fm` - 
- `support-debug` - 
- `support-dump-analysis` - 
- `support-trace-profile` - 
- `workaround-helper-class` - 
- `workaround-run-sequence` - 
- `workaround-customizing` - 
- `workaround-logs` - 
- `workaround-texts` - 
- `workaround-field-catalog` - 
- `workaround-transport-keys` - 
- `workaround-version-history` - 
- `workaround-class-enhancement` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-logs-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-texts-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-field-catalog-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-transport-keys-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-version-history-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-class-enhancement-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact-ro`, `mcp-abap-adt-compact-http-ro`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-dump-analysis` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-tiny`, `mcp-abap-adt-tiny-http`

- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-logs-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-texts-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-field-catalog-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-transport-keys-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-version-history-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-class-enhancement-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-tiny-ro`, `mcp-abap-adt-tiny-http-ro`

- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

## Cloud system (`cloud`)

### `mcp-abap-adt`, `mcp-abap-adt-http`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `unit_test`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `function_module`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `development-change-activate` - 
- `development-create-rap` - 
- `development-run-class-or-fm` - 
- `support-debug` - 
- `support-dump-analysis` - 
- `support-trace-profile` - 
- `workaround-helper-class` - 
- `workaround-run-sequence` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-ro`, `mcp-abap-adt-http-ro`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`, `log`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-dump-analysis` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact`, `mcp-abap-adt-compact-http`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `package`, `service_definition`, `service_binding`, `function_module`, `behavior_implementation`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `list`, `get`, `objects`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `development-change-activate` - 
- `development-create-rap` - 
- `development-run-class-or-fm` - 
- `support-debug` - 
- `support-dump-analysis` - 
- `support-trace-profile` - 
- `workaround-helper-class` - 
- `workaround-run-sequence` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact-ro`, `mcp-abap-adt-compact-http-ro`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-dump-analysis` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-tiny`, `mcp-abap-adt-tiny-http`, `mcp-abap-adt-tiny-ro`, `mcp-abap-adt-tiny-http-ro`

- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

## No system kind stated (stdio inspection mode, an embedder that states none)

### `mcp-abap-adt`, `mcp-abap-adt-http`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `unit_test`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `function_module`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `development-change-activate` - 
- `development-create-rap` - 
- `development-run-class-or-fm` - 
- `support-debug` - 
- `support-dump-analysis` - 
- `support-trace-profile` - 
- `workaround-helper-class` - 
- `workaround-run-sequence` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-ro`, `mcp-abap-adt-http-ro`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`, `log`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-dump-analysis` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact`, `mcp-abap-adt-compact-http`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `package`, `service_definition`, `service_binding`, `function_module`, `behavior_implementation`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `list`, `get`, `objects`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `development-change-activate` - 
- `development-create-rap` - 
- `development-run-class-or-fm` - 
- `support-debug` - 
- `support-dump-analysis` - 
- `support-trace-profile` - 
- `workaround-helper-class` - 
- `workaround-run-sequence` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact-ro`, `mcp-abap-adt-compact-http-ro`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`
- `analytics-explain-report` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-dump-analysis` - 
- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-tiny`, `mcp-abap-adt-tiny-http`, `mcp-abap-adt-tiny-ro`, `mcp-abap-adt-tiny-http-ro`

- `analytics-explain-report-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-change-impact-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-find-usages-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-document-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

## Legacy system (`legacy`)

### `mcp-abap-adt`, `mcp-abap-adt-http`, `mcp-abap-adt-ro`, `mcp-abap-adt-http-ro`, `mcp-abap-adt-compact`, `mcp-abap-adt-compact-http`, `mcp-abap-adt-compact-ro`, `mcp-abap-adt-compact-http-ro`, `mcp-abap-adt-tiny`, `mcp-abap-adt-tiny-http`, `mcp-abap-adt-tiny-ro`, `mcp-abap-adt-tiny-http-ro`

No prompt is listed.


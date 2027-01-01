# MCP Prompts - MCP ABAP ADT Server

Generated from the prompts every binary lists under each set and profile (`tests/fixtures/tools/listed-prompts.json`, by `npm run docs:tools`), not from docs.

## What a prompt is

A prompt is a ready-made request the MCP client offers the user. Claude Code, in [its own words](https://code.claude.com/docs/en/mcp.md#use-mcp-prompts-as-commands), "lists each MCP prompt as `/servername:promptname (MCP)`. Typing `/mcp__servername__promptname` also runs it." For a server named `abap`, `get` is listed as `/abap:get (MCP)`, and `/mcp__abap__get class ZCL_DEMO` runs it. Other clients show prompts in their own pickers. The server answers with an instruction that names the tools to call, in order, with the arguments filled from the values the user gave. The model follows the instruction with the tools the same binary serves.

Nine operation prompts: `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`, `transport`. They are listed only with `--tool-prompts=on` (`MCP_TOOL_PROMPTS=true`, YAML `tool-prompts.enabled: true`; lib: `BaseMcpServer`'s `toolPrompts: true`): off by default since 26.6.0, a binary lists only the prompts that run a script or state a goal — the prompt catalog — and `prompts/get` answers an operation prompt as an unknown prompt. The listings below show them as `--tool-prompts=on` lists them. The object prompts take `object_type` and `name` (a function module also takes `function_group`, except in `unit_test`, whose run names the module alone and covers the ABAP Unit tests of its whole function group); `object_type`, `transport`'s `action` and `where_used`'s `container` complete in lower case and are accepted in any case. Each binary lists the prompts its tools serve, and the `object_type` values its tools serve on the system kind. The guides' prompt catalog follows them ([The prompt catalog](#the-prompt-catalog)).

## Autocompletion

A client that supports MCP completion (`completion/complete`) completes a prompt's closed arguments with exactly what this binary serves, matching what the user typed without regard to case:

- `object_type` (every object prompt, `unit_test`, `where_used`): the values this binary's tools serve on the system kind, after applying the tool policy, in lower case.
- `transport` `action`: the actions this binary serves.
- `transport` `object_type`: the transport object types, when the action given takes one (or no action is given yet).
- `where_used` `container`: the values the where-used tool lists, while the `object_type` given so far is `text_elements` or none is given yet.
- `unit_test` `include_subpackages`: `true`, `false`.
- `client` (every scripts prompt) takes `claude`, `codex`, `antigravity`, or `other`.

A client without completion reads the same values in the argument's description: each closed argument's description is a short sentence followed by exactly the values its completion offers, from the one list both are built from, e.g. `What to do with transport requests: create, create_task, list, …`. The `transport` `object_type` description names the actions that read it. A prompt's own description states what it does; the tools it asks the model to call are named in its instruction and on the tool pages.

The lists per binary and kind below are these completions.

## Refusal

`object_type` (every object prompt, `unit_test`, `where_used`) and the `transport` `action` are optional, so a client that checks required arguments itself (Claude Code's slash command, whose hint shows argument names only) still sends the call. When every other required argument is given (`name` on the object prompts, `unit_test` and `where_used`), a `prompts/get` without one, or with a value the binary does not serve (unknown, not served on the system kind, or denied), is answered with no error and no call: one line naming the argument and listing the values it takes — the same list as its completion and its description — and telling the model to ask the user, e.g. `No action was given. The transport prompt takes: create, create_task, list, get, objects, log, add_object, remove_object, move_objects, sort_compress. Ask the user which one they want, then call it again.` or `The object_type "<value>" is not served by this server. The <prompt> prompt takes: <list>. Ask the user which one they want, then call it again.`

Every other refusal is the protocol's invalid-params error, with no instruction. A required argument that is absent (`name` included, so `get` with `{}` or with only an unserved `object_type`) is refused by the MCP SDK's argument check before the prompt runs; one that is blank: `<prompt>: <argument> is required.` A `transport` `object_type` the transport object types do not hold: `transport: object_type "<value>" is not served by this server; it serves <list>.` A `function_group` given for an `object_type` whose steps read none: `<prompt>: function_group is read with object_type function_module only.`.

A prompt lists only the `object_type` values supported by tools available under the [tool policy](ACCESS_RESTRICTIONS.md). A prompt with no supported values is omitted.

## `choose-profile`

New in 26.6.0. No argument. Listed only where [`UseProfile`](ACCESS_RESTRICTIONS.md#switching-the-profile-at-run-time-useprofile)
is served. Its text lists exactly the profiles `UseProfile` takes on this start — the ones the restrictions leave a tool,
and the one it started with —, the kinds of work, `tiny`, the config file's own and
[those kept in the server](OWN_PROFILES_PROMPTS_GUIDES.md#a-tool-profile), each with its one-line purpose where it states one, and the profile served at the
start. It tells the agent to work from the conversation: no task yet → ask which profile fits the work; a task
already given → offer the one or two profiles that fit it best, each with one line on why; every offer ends with "something else — describe it, or let's discuss"; it switches with `UseProfile` only after the user
chose. Its last line says what to do when the client did not reload its tools after the switch: call them inside a
script with `mcp.call` (only where the model is served the run tool), or start the server with `--profile <name>`;
and that `FindTool` follows the switch.

## The prompt catalog

Beside the operation prompts, the guides provider offers a prompt per use case of the shipped profiles and per use case of your own work, per workaround and per library script. [Your own prompts](OWN_PROFILES_PROMPTS_GUIDES.md#a-prompt) follow them. Without the guides (`--guides off`, a plain registration, an embedder without the guides provider) no catalog prompt is listed: the operation prompts with `--tool-prompts=on`, your own, and `choose-profile` where `UseProfile` is served.

- **Use cases** — `<profile>-<use case>` (`read-code-explain-development`, `support-analyze-dump`): the goal, the values you give, each passed on as you wrote it, and the profile whose tools reach the goal, in the sections `<goal>`, `<arguments>` and `<profile>`. What you want to know (`purpose`) or ask for (`request`) is stated with the goal. Where another profile is in use the text asks for the switch with `UseProfile` first; under `--profile full` it names no profile. Getting a prompt changes nothing on the server. A required argument that is blank, or none of those of which one is needed, is refused by name (`<prompt>: give a or b.`). Listed on every set, where a tool its goal needs is served: on `--set ro` none that creates, changes or deletes; and, where `UseProfile` is not served, only those of the profile in use. The text does not say which tools to call or in which order: it says what a good answer holds, and the profile and the guides give the means. Where the task reads many objects or much code, the section `<guides>` names the guide on [reading much](GUIDES_AND_LIBRARY.md#the-guides), where that guide is served.
- **Your own work** — `tiny-write-script`, `tiny-write-prompt`, `tiny-write-guide`, `tiny-write-profile`: a document of your own written and stored, a new one or, with `uri`, a change of a stored one (`uri` only where `ReadResource` and `DiscardResource` are served too). The goal states the format, the call that writes it, the scopes this server keeps it in, how a stored one is changed (a copy in the scope of the old one, and nothing is discarded where the store does not take that kind there; a prompt or a profile written for the other family's tools is left alone, since this server could not write it again) and an example. The example names only calls that this server serves to scripts: who uses each of the objects given, in parallel, the lists stored and their counts and URIs answered, or, where that is not served (`legacy`, a denied call), the stored texts; where those are denied too there is none. Listed under every profile, where the writing call is served there or after a switch to `tiny` and the server keeps the kind; the text asks for `--profile tiny`'s tools with `UseProfile` only where the profile in use lacks one it needs.
- **Workarounds, with tools** — `workaround-<name>` (`workaround-logs`): the steps of the guide `mcp-abap://guide/workaround/<name>` the model takes with the tools it calls itself, every tool named one the model is served (a tool only scripts may call is left out, and so is a step that needs one) and no script at all — a step the page words as work inside a script (`In one script: …`) is left out; listed only where one of its steps can be taken. Listed on core and compact, not on tiny (whose model calls no such tool), and there under `--profile full` alone. Its arguments are the subject the page starts from, in its own words.
- **Scripts** — `<group>-<name>-script` (`analysis-examine-change-script`, `workaround-logs-script`): the script route alone: one run of a library script, by its URI (`RunScript`, compact `HandlerScript` `run`), what the run does, what follows it (the composing analysis scripts: the excerpt script on the corpus index the run answered) and the read notes — never the steps of the workaround, which the script takes. On tiny, whose model calls no ABAP tool, the workaround's steps that need a tool are kept, worded as calls inside a script of the model's own, where a script may call that tool. `analysis-explain-development-script` and `analysis-examine-change-script` run a composing script and are listed only where a script may run a script; `analysis-write-specification-script` runs one that runs a composing script and is listed only where the nesting depth is at least 2; the workarounds with a script run it, each listed only where one of its script's ways of reading is given ([What a run does here](GUIDES_AND_LIBRARY.md#the-script-library)). Beside them, the eight per-script prompts `analysis-<script>`, one run of each analysis script. Listed on core, compact and tiny, under `tiny` and `full`, and under `analysis` its three composing ones and under `support` `support-script-generation-script`, under no other profile; and only where the model can run a script by its URI and code runs on the system (not on `legacy`, where nothing runs code through ADT: no scripts prompt and no library script is listed there).

Nothing switched off is shown: a prompt is listed only where what it needs is served — its tools after the [tool policy](ACCESS_RESTRICTIONS.md), its script (`--script-library`), the system kind (the workarounds that call function modules checked on premise only are not listed on `cloud` or with no kind stated). A scripts prompt's arguments are `client` first (so a client passing arguments by position reaches it), then its script's `@input` members, the required ones before the optional ones (an argument whose type is not a string is written as JSON, e.g. `["ZCL_A","ZCL_B"]`; one that is not JSON is refused `<prompt>: <argument> is written as JSON.`). Every text asks the model to say why it takes each step. A long run is launched as the client runs one ([Long script runs](CLIENT_CONFIGURATION.md#long-script-runs)); `client` picks that paragraph, and the four texts of a prompt differ in it alone; after the run, whoever needs what it stored reads it from the run's index with `ListResources` and `ReadResource`, so a scripts prompt is listed only where the model calls both. A subagent calls from the main agent's session: on stdio through the same server connection; over Streamable HTTP it is handed the long session's `state_handle` (or the `x-mcp-state-handle` header), so the run and the resources it stores live in that session. The four `client` values:

- `claude`: the run call is made once and waits until the run ends, bounded by Claude Code's per-tool time limit; work that may take longer is split into runs that each fit, and the model reads what the run stored and reports.
- `codex`: the run call is handed to a subagent, which makes the one waiting call, does the reading it was asked to do and returns the run's answer as it came (the index URI, each stored resource with its URI and one-line description, `next`), and the model goes on; Codex needs `[agents] enabled = true` and the server's `tool_timeout_sec` above the run time.
- `antigravity`: the run call is handed to a subagent (`invoke_subagent`), which makes the one waiting call, does the reading it was asked to do and returns the run's answer as it came (the index URI, each stored resource with its URI and one-line description, `next`); the server's `timeoutSeconds` must be above the run time.
- `other`: the run call is one waiting call, bounded by the client's per-tool time limit; work that may take longer is split into smaller runs that each fit.

Any other value is refused `<prompt>: client is one of claude, codex, antigravity, other.`

### Goals

#### `read-code-explain-development`

Explain a development.

- `object` (required): What to explain, by its type and name: a program, a class, a BAdI, an enhancement, a view, a service binding or another object.
- `purpose`: What you want to know, in your own words: how the total is computed, who uses it. Not given, the whole task is answered.

#### `read-code-write-specification`

Write a specification.

- `object`: One object to specify, by its type and name: a transaction, a report, a class, a function module or a CDS view.
- `package`: The package whose development is specified.
- `transport`: The transport request whose objects are specified.
- `kind`: A functional or a technical specification.

#### `read-code-find-business-rule`

Find a business rule.

- `effect` (required): What you know of the rule: a message with its class and number, or its text; a status value; a customizing table; or a term the code uses.
- `package`: The package whose source is searched.
- `object`: An object you suspect, by its type and name.

#### `read-code-find-enhancements`

Find the enhancements and BAdIs of a process.

- `process` (required): The transaction or the program the process starts with.
- `package`: The package of the process whose source is searched for BAdI calls.
- `class`: A class of the process whose enhancements you want.

#### `read-code-find-authorization-checks`

Which authorizations the code checks.

- `scope` (required): The transaction, report, class, function module, CDS view or package to look at.
- `authorization_object`: The one authorization object you are interested in.

#### `model-trace-field`

Trace a field.

- `field` (required): The field, with the table, structure or CDS view it belongs to.
- `package`: The package whose source is searched for the code that fills it.

#### `model-find-reusable-api`

Find a reusable API.

- `need` (required): What the API is to do, in your own words, with the names or terms it may carry.
- `package`: A package to look in.
- `kind`: The kind you want: a class, an interface, a function module or a CDS view.

#### `model-package-overview`

Overview of a package.

- `package` (required): The package, by its name.
- `purpose`: What you want to know, in your own words: what it is for, who uses its tables. Not given, the whole task is answered.

#### `model-check-data`

Check data against an assumption.

- `object` (required): The table or CDS view, with the field in question.
- `assumption` (required): What the data is assumed to be.
- `selection`: The client, keys or values that narrow the rows.

#### `changes-examine-change`

Examine a change.

- `object`: The object the change is of, by its type and name, with the one method, routine or field if it is only that. With no version and no planned change given, its saved change is examined.
- `transport`: The number of the request or task; or a developer, whose requests are listed and looked through: of the released ones those of the last 14 days.
- `from`: For the object: the older version, or the date since which its changes are shown.
- `to`: For the object: the newer version or date; without it, the newest version in the list.
- `change`: The planned change, in words or as the new source.
- `purpose`: What you want to know, in your own words: why it was made, who is affected. Not given, the whole task is answered.

#### `quality-check-quality`

Check the quality of code.

- `object` (required): What to check, by its type and name: one object, several, or those of yours that are not activated yet.
- `purpose`: What you want to know, in your own words: whether it can be released, which findings are serious. Not given, the whole task is answered.

#### `support-analyze-dump`

Analyze a short dump.

- `dump` (required): The dump: its ID, or the user, the program and the time it happened at.
- `purpose`: What you want to know, in your own words. Not given, the whole task is answered.

#### `support-analyze-execution`

Analyze how a program runs.

- `purpose` (required): What you want to know, in your own words: why the total is wrong, when the status changes, why the run takes so long.
- `object`: What runs, by its type and name: a report, a class, a transaction, a function module or a service, and how it is started.

#### `support-analyze-failing-request`

Analyze a failing OData or RAP request.

- `service` (required): The service, its binding or the URL of the request that fails.
- `error`: What was answered: the message, the HTTP status, the user and the time.
- `purpose`: What you want to know, in your own words. Not given, the whole task is answered.

#### `support-find-message-origin`

Find where an error message comes from.

- `message` (required): The message: its class and number, or its text as it is shown.
- `object`: Where it appears: the transaction, the report, the service or the package to look in.
- `purpose`: What you want to know, in your own words. Not given, the whole task is answered.

#### `support-find-missing-authorization`

Find the authorization a user is missing.

- `object` (required): What the user was refused: the transaction, the report, the service or the function, and the step.
- `message`: What was shown: the message, or the failed check as transaction SU53 or a trace names it.
- `user`: The SAP user who was refused.

#### `debug-debug-program`

Debug a program.

- `purpose` (required): What you want to know, in your own words: which value a variable has at a line, when the status changes, why a branch is not taken.
- `object`: What runs, by its type and name: a report, a class, a function module or a service, and how it is started.

#### `development-write-code`

Write or change code.

- `request` (required): What the code has to do, or what has to change in it, in your own words.
- `object`: The report, class, interface or function module to change, or the name of the new one, by its type and name.
- `package`: The package new objects go into: an existing one, or the name of a new one to create.

#### `development-build-alv-report`

Build or change an ALV report.

- `request` (required): What the report has to show, or what has to change in it, in your own words.
- `object`: The report to change, or the name of the new one.
- `package`: The existing package new objects go into.

#### `development-implement-badi`

Implement a BAdI.

- `request` (required): The BAdI, or its enhancement spot, and what the implementation has to do, in your own words.
- `object`: The implementing class to change, or the name of the new one.
- `package`: The existing package new objects go into.

#### `development-modify-standard`

Enhance or modify SAP code.

- `request` (required): What the SAP code has to do differently, and where, in your own words.
- `object`: The SAP program, include, function group or class to enhance or modify.
- `package`: The existing package new objects go into.

#### `development-build-pdf-form`

Build or change a PDF form and its print program.

- `request` (required): What the form has to print, or what has to change in it or in its print program, in your own words.
- `object`: The form and the print program to change, or the names of the new ones.
- `package`: The existing package new objects go into.

#### `development-change-sapscript-form`

Change a SAPscript form and its print program.

- `request` (required): What the form has to print, or what has to change in it or in its print program, in your own words.
- `object`: The form and the print program to change.
- `package`: The existing package new objects go into.

#### `development-user-exit`

Implement a customer exit.

- `request` (required): What the exit has to do, and in which program or transaction, in your own words.
- `object`: The exit’s function module or SAP enhancement, or the customer include.
- `package`: The existing package new objects go into.

#### `development-build-data-model`

Build or change a data model.

- `request` (required): What the model has to hold, or what has to change in it, in your own words.
- `object`: The domain, data element, structure, table, table type or CDS view to change, or the name of the new one, by its type and name.
- `package`: The existing package new objects go into.

#### `development-build-service`

Build or change a RAP application or an OData service.

- `request` (required): What the application or the service has to offer, or what has to change in it, in your own words, and whether it is for a user interface or a Web API.
- `object`: The view, behavior definition, service definition or service binding to change, or the name of the new one, by its type and name.
- `package`: The existing package new objects go into.

#### `development-test-code`

Write and run tests.

- `object` (required): What is tested, by its type and name: a class, a report, a function module, a CDS view or a package.
- `request`: What the tests have to prove, in your own words. Not given, the tests there are run.

#### `development-fix-findings`

Correct what a check reports.

- `object`: The object to correct, by its type and name.
- `package`: The package whose objects are checked and corrected.
- `result`: The stored ATC result to work through, by its display ID.
- `variant`: The check variant of a new ATC run; without it, the system's own.

#### `development-prepare-transport`

Prepare a transport.

- `transport`: The number of the request or task to prepare; without it, a new request is created.
- `objects`: The objects that belong to it, or the change they make.
- `description`: What a new request is for; it becomes its text.

#### `development-restore-version`

Restore an earlier version.

- `object` (required): The object, by its type and name.
- `version` (required): Which version comes back: a date, a transport, or the one before a change you describe.

#### `development-delete-objects`

Delete objects.

- `objects` (required): What to delete: the objects by type and name, or the package they are in.
- `transport`: The request that records the deletions; a local object needs none.

#### `development-use-abapgit`

Work with abapGit.

- `request` (required): What to do: link, pull, push, switch the branch or end the link, and what for.
- `package`: The package the repository is linked to.
- `repository`: The HTTPS address of the remote repository, for a new link.
- `branch`: The branch; without it, the one the repository is linked on.

### Your own work

#### `tiny-write-script`

Write a script.

- `request` (required): What the script is for, in your own words: the work it does and what it answers.
- `uri`: The URI of the stored script to change. Not given, a new one is written.

#### `tiny-write-prompt`

Write a prompt.

- `request` (required): What the prompt is for, in your own words: the goal, and what changes from one time to the next.
- `uri`: The URI of the stored prompt to change. Not given, a new one is written.

#### `tiny-write-guide`

Write a guide.

- `request` (required): What the guide is for, in your own words: the work, and what must be known to do it well.
- `uri`: The URI of the stored guide to change. Not given, a new one is written.

#### `tiny-write-profile`

Write a tool profile.

- `request` (required): What the profile is for, in your own words: the work its tools are to do.
- `uri`: The URI of the stored profile to change. Not given, a new one is written.

### Workarounds, with tools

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

Read application log messages (SLG1) and background job logs (SM37): each step names the tool, the tables or the helper class that reads it. Step by step, with this server's tools.

- `log` (required): The log to read: an application log (its object, subobject, external number, date or user, or its log numbers) or a background job (its name).

#### `workaround-texts`

Read the long texts no ADT tool reads: SAPscript texts (SO10, forms and the long texts of documents), object documentation and message long texts (SE61); each step names the tool or the helper class that reads it. Step by step, with this server's tools.

- `text` (required): The text to read: a document (its class and object), a message long text (its message class and number) or a SAPscript text (its object, name, ID and language).

#### `workaround-field-catalog`

Read what the resolved field list of a table, a structure or a view does not state (offsets, domains, check tables, labels, fixed values) from the dictionary tables, and the offsets with DDIF_FIELDINFO_GET. Step by step, with this server's tools.

- `object` (required): The table, structure or database view whose field catalog is read.

#### `workaround-transport-keys`

Read the table keys of a transport request and its tasks (which entries of a table or customizing object it carries), which the transport tools name but do not read. Step by step, with this server's tools.

- `transport` (required): The transport request (or task) whose table keys are read.

#### `workaround-version-history`

Read the versions of an object whose history ADT does not serve (a package, a view, a message class, text elements, an enhancement other than a source code plugin, an older version of a class enhancement; a data element or a domain where the version tools do not list it) with the version function modules, through a helper class. Step by step, with this server's tools.

- `object` (required): The object whose version history is read: its name and its type.

#### `workaround-class-enhancement`

Read the code of a class enhancement (an enhancement implementation of a class), or of each active one of a class, which ADT does not serve as one object: it is read include by include. Step by step, with this server's tools.

- `object` (required): The class enhancement to read, by its name; or the class whose active class enhancements are read.

### Scripts prompts

#### `analysis-explain-development-script`

Explain a report, class, function module, CDS or RAP object, or document the objects in a package or transport. One run of the library script development-overview.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `root`: With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (function modules with their group, PERFORM … IN PROGRAM, SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step only, its outline alone, and not followed. A standard root (no namespace) has no development of its own unless packages, namespace or development say otherwise: the walk reads the root, its logical database and what the root calls, each whole; what the logical database calls is one step outside, as outlines; what the called objects call is not read.
- `depth`: With root only: at most this many hops of references from the root, as corpus takes it (0 reads the root with its includes alone); absent, the walk goes on to the full closure inside the development.
- `packages`: The development's packages, each with its subpackages.
- `transports`: The development's transport requests; none by default: give them to take in the standard sources the development modifies, which are counted only by a mark of one of its requests.
- `transport`: One transport request whose objects to read, instead of a root or packages.

#### `analysis-examine-change-script`

List the users of an object or one of its parts, or assess what a change would affect. One run of the library script impact-analysis.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `root` (required): The object to change, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (function modules with their group, PERFORM … IN PROGRAM, SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step only, its outline alone, and not followed. A standard root (no namespace) has no development of its own unless packages, namespace or development say otherwise: the walk reads the root, its logical database and what the root calls, each whole; what the logical database calls is one step outside, as outlines; what the called objects call is not read.
- `depth`: At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed).

#### `analysis-write-specification-script`

Write a specification of an object, package or transport from collected data, checks, messages and outputs. One run of the library script collect-facts.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `root`: With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module), read whole with its includes; how far beyond is depth.
- `depth`: With root only: at most this many hops of references from the root, as corpus takes it. Default 0: the root with its includes alone, not the development around it. Give 1 to read what the root calls as well, more for further hops: what a program puts out, reads or checks inside the function modules, classes and programs it calls is found from 1 on.
- `packages`: The development's packages, each with its subpackages.
- `transports`: With packages: the development's transport requests, to take in the standard sources it modifies.
- `transport`: One transport request whose objects to read, instead of a root or packages.

#### `support-script-generation-script`

Write and run a script of your own where no library script does the work: reuse the library, read in parallel, answer a summary and the data. Scripts of your own, run with this server's run tool.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `task` (required): What the script is to do: the objects it reads, what it works out, what it returns.

#### `workaround-logs-script`

Read application log messages (SLG1) and background job logs (SM37): each step names the tool, the tables or the helper class that reads it. One run of the library script read-application-logs.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `lognumbers`: The log numbers, as SLG1 shows them (leading zeros may be left out).
- `object`: The log object.
- `subobject`: The log subobject, or a pattern with *; _ and % in it are themselves.
- `external_id`: The external number, or a pattern with *; _ and % in it are themselves.
- `from`: The earliest log date, YYYY-MM-DD.
- `to`: The latest log date, YYYY-MM-DD.
- `user`: The user who wrote the log.
- `language`: The one-letter SAP language key of the message texts (default the logon language).

#### `workaround-texts-script`

Read the long texts no ADT tool reads: SAPscript texts (SO10, forms and the long texts of documents), object documentation and message long texts (SE61); each step names the tool or the helper class that reads it. One run of the library script read-documentation.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `language` (required): The one-letter SAP language key (E, D, …) the documents and messages are read in; one that names its own language is read in that one.
- `documents`: The documents, each { id, object, language?, type? }: id the document class (DE data element, FU function module, CL class, NA message long text, …), object its name as SE61 keeps it, language a one-letter SAP language key where it differs from the top-level language, type E or T (without it: where SQL is read, the newest active version of either, E before T in the same version; in the helper class E, as DOCU_GET reads by default, so a document with a T version only is found by SQL alone).
- `messages`: Message long texts, each { class, number, language? }: the message class and the message number, language where it differs from the top-level language; read as the document NA <class><number>.

#### `workaround-field-catalog-script`

Read what the resolved field list of a table, a structure or a view does not state (offsets, domains, check tables, labels, fixed values) from the dictionary tables, and the offsets with DDIF_FIELDINFO_GET. One run of the library script read-field-catalog.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `objects` (required): The tables, structures or database views.
- `language`: The one-letter SAP language key of the labels and fixed value texts (default the logon language).
- `offsets`: true: read the offsets also where only a temporary helper class gives them (default false: then they are read over RFC, else said unread).

#### `workaround-transport-keys-script`

Read the table keys of a transport request and its tasks (which entries of a table or customizing object it carries), which the transport tools name but do not read. One run of the library script read-transport-keys.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `requests` (required): The transport requests or tasks.

#### `workaround-version-history-script`

Read the versions of an object whose history ADT does not serve (a package, a view, a message class, text elements, an enhancement other than a source code plugin, an older version of a class enhancement; a data element or a domain where the version tools do not list it) with the version function modules, through a helper class. One run of the library script read-version-history.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `name` (required): The object's name as the version directory (VRSD) keeps it: a program include padded with = as SAP pads it, a class enhancement by its own name.
- `type` (required): The version object type (VRSD-OBJTYPE): DTED data element, DOMD domain, DEVC package, VIED view, TABD table, MSAD message class, MESS message, ENHO enhancement implementation, REPS program or include source; DTEL, DOMA, VIEW, TABL and MSAG are taken for theirs.
- `version`: A version to read (0 or 'active': the active one): its code for REPS and ENHO, its definition as text for DTED and DOMD; any other type is refused.

#### `workaround-class-enhancement-script`

Read the code of a class enhancement (an enhancement implementation of a class), or of each active one of a class, which ADT does not serve as one object: it is read include by include. One run of the library script read-class-enhancement.js.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `enhancement`: With enhancement: the class enhancement's name (an enhancement implementation of a class); all its includes are read.
- `class`: With class: the enhanced class; each of its active class enhancements is found and all its includes read.

#### `analysis-corpus`

Reads ABAP code unit by unit — from a root object, a package, a transport, a list of objects or a development; stores it in session resources and returns the URIs of the index, its overview and the dynamic-call candidates.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `package`: With package: the package whose objects are read (the mode: give package, objects, transport, root or development).
- `objects`: With objects: the objects to read, each { type, name }: type CLAS, INTF, PROG or FUGR (or CLAS/OC, INTF/OI, PROG/P, FUGR/F); one given twice is one.
- `transport`: With transport: a transport request (or task): its objects are the corpus — one development. An entry for a part of a class (a method, a section) reads the class; one for a function module, its function group; an entry of another kind is named among the objects left unread.
- `root`: With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (a function module's function group, the program of PERFORM … IN PROGRAM, the program of SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step, its outline alone, and left unfollowed. A standard root (an SAP report or class, outside every namespace) has a development only where packages, namespace or development give one, as SAP's packages are SAP's own (a standard package such as a report's can hold hundreds of objects that call each other): the walk reads the root and its logical database whole, and what the root calls — function groups, classes, programs, its own package's included — whole too (called, outside the development), each left unfollowed; what the logical database calls is one step outside, as outlines. A report and its includes, its logical database, and the code of what it calls: what explaining the report needs.
- `development`: With development: the URI of a development (development.js's development_uri; a corpus index is refused, as it keeps neither the members nor the request entries). It is the development as it was when development.js ran. Alone: its own objects of code are the corpus, with its modifications and enhancements. With root: the development the walk stays in — or a scope (packages, transports, namespace) in its place, computed here as development.js computes it. An object is inside when its package is in the hierarchy, or when it is in one of the requests and in the namespace.
- `packages`: With root and a scope: the development's packages, each with its subpackages (default the root's main package; empty for a standard root).
- `transports`: With root and a scope: the development's transport requests (default those in the root's version history).
- `namespace`: With root and a scope: the development's namespace (default the root's: /NS/, Z or Y; empty for standard).
- `depth`: With root: at most this many hops of references (0 reads the root alone); absent, the walk goes on inside the development until it finds no new object (for a standard root: the root, its logical database and what the root calls, and what the logical database calls as outlines).
- `subpackages`: With package: read its subpackages' objects too (default false).
- `name`: The corpus's name, which starts the description of its index, candidates and graphs (default <TYPE> <root> and what it reaches, TRANSPORT <request>, DEVC <package>, or the first object).

#### `analysis-where-used`

Finds every object that uses the given one — a class (CLAS), interface (INTF), program (PROG), include (INCL), function module (FUNC) or group (FUGR), table (TABL/DT), structure (TABL/DS), table type (TTYP), data element (DTEL), domain (DOMA), CDS view (DDLS) or dictionary view (VIEW/DV) — and builds the finished table of the uses: object, type, package, for an include its main program as SAP's list names it, line number, the line of code and the lines that complete its statement. The script itself collects all the data — SAP's where-used list, the active source of each user, the lines that name the object — and builds the table from it: the object's type and name are all it needs, and the table is ready to report. Inside a development also who uses the users (the reverse dependency graph); stores the result in session resources, returns their URIs. The users of one object with the line of each use are also the where-used list's alone: at detail full, then the users' object identifiers, two calls and no run; the script is for many objects, a corpus, a development's closure, or uses whose statements are wanted whole.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index`: With index: the URI of a corpus index (index_uri): the classes, interfaces and programs of its development, and the function modules of its development's function groups, are the targets (with what its development changes); a standard object it read only to explain them — called, or an outline one step outside — stays out (its users belong elsewhere), as does one another development alone modified. A group's modules are its outline's, those whose source went unread too. Give this or targets.
- `targets`: With targets: the objects whose users are wanted, each { type, name }: type CLAS (class), INTF (interface), PROG (program), INCL (include), FUNC (function module, its name GROUP|FM, or with group, or the group found by a search), FUGR (function group), TABL/DT (table), TABL/DS (structure), TTYP (table type), DTEL (data element), DOMA (domain), DDLS (CDS view), VIEW/DV (dictionary view), PROG/PX (text elements, with container: whose they are, program or function_group; a target lacking it is a gap), or the ADT code of any other type the where-used list takes. A target given twice is one; a function module that is missing, or in another group, is a gap and the other targets are searched.
- `development`: The URI of the development the walk stays in (development.js's development_uri, or a corpus index with one); default the index's, else the one around the first target, from packages, transports and namespace — the scope, given in its place. A user inside it is followed to the closure; a user outside it is shown with its lines, and its own users are not searched.
- `packages`: With a scope: the development's packages, each with its subpackages (default the first target's main package; none for a standard target).
- `transports`: With a scope: the development's transport requests (default those in the first target's version history).
- `namespace`: With a scope: the development's namespace (default the first target's).
- `depth`: At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed).

#### `analysis-development`

Computes a development (packages, namespace, transports, members) from a root or packages; stores it in a session resource, returns its URI.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `root`: With root: the object the development is around, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module); give this or packages.
- `packages`: With packages (or beside root): the development's packages, each with its subpackages (default the root's main package: the top package above the root's package, below its structure package; a standard root, outside every namespace, has an empty default, as SAP's packages are a development of SAP's own, and its development then has zero members).
- `transports`: The development's transport requests (default those in the root's version history).
- `namespace`: The development's namespace (default the root's: /NS/, Z or Y; standard SAP has an empty one).
- `name`: The development's name, which starts its resource's description (default the root, else the first package).

#### `analysis-call-graph`

Builds the call graph of a corpus: which unit calls which; stores it in session resources and returns the URIs of the graph and its overview, with counts.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): The URI of the corpus index the corpus script answered (index_uri).
- `development`: The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark.

#### `analysis-dependency-graph`

Builds the dependency graph of a corpus: which object uses which; stores it in a session resource and returns its URI, with counts.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): The URI of the corpus index the corpus script answered (index_uri).
- `development`: The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark.

#### `analysis-code-facts`

Extracts from a corpus's code what it does, statement by statement — the inputs (selection screen fields with their texts, parameters of function modules and public methods, files read), the database tables with their access, the fields named of them with description, data element, type and key, the messages with their texts, the authorization checks, the external calls (RFC, SUBMIT, transactions, update task), every call of a function module, the calls into enhancements (BAdIs, customer functions), the outputs, each with its kind and the calls that lead to it from the root, the events in their order with what each calls, the conditions and the screens — and builds one finished table of each: object, unit, include, line number and the statement as written. The script itself collects all the data: it reads every unit of the corpus from this session's resources and takes each statement apart, and reads from SAP the text elements, the message classes, the fields of the tables and the superclasses the rows need, each once; the index of the corpus is all it needs, and the tables are ready to write from; stores them in session resources, one per table, returns their URIs.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): The URI of the corpus index the corpus script answered (index_uri).

#### `analysis-excerpt`

Excerpts a corpus's stored code by unit, include, line range or text, from the stored resources alone; stores them in a session resource, returns its URI.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): The URI of the corpus index the corpus script answered (index_uri).
- `take` (required): What to take, each { unit, include, from, to, pattern }, all optional but one: unit, a unit's id as the corpus names it (`CLAS <class> / method <method>`, `FUGR <group> / function <module>`), or its part's name alone (`<method>`, `<module>`) where one unit of the corpus has it; include, an include's name, with its namespace where it has one (`/NS/INC`), a class's local include by its kind (definitions, implementations, macros, testclasses), or its URI; from and to, the first and last line — of the unit, counted from 1, or of the include, by the numbers the code resources show; pattern, a text a line must hold, case ignored: each such line comes with the rest of its statement.
- `format`: How the excerpts resource is written: json (the default) or lines — plain text, each excerpt a line `# <unit>`, a line `## <include>` wherever the include changes, and one line per line taken, `<line>: <text>` by the include's numbers (`+<unit line>: <text>` where no include is known), the shortest form to read or quote.

#### `analysis-classes`

Reads classes, each structured; stores them in session resources and returns the URIs written, what each holds, and the next steps.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `classes` (required): The class names to read, as an array of names.
- `name`: The name of the set, which starts the description of its index (default CLAS <first class> and N more).

#### `analysis-read-sapscript-form`

Reads a SAPscript form whole — header, pages, windows with their placement, paragraphs, each window's elements and INCLUDEs — and the texts its INCLUDEs name; returns { summary, data }. Does not look for where the form is used.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `form` (required): The form's name.
- `language`: A one-letter SAP language key: the language whose texts (TXT) are read. Absent: the language of the definition.

`prompts: false` on `BaseMcpServer` lists none; `registerAbapPrompts(server, registry)` adds the operation prompts to a plain registration ([HANDLER_EXPORTER.md](../architecture/HANDLER_EXPORTER.md)).

## On-premise system (`onprem`)

### `mcp-abap-adt --set rw --profile full`, `mcp-abap-adt-http --set rw --profile full`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `unit_test`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `function_module`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-build-alv-report`
- `development-implement-badi`
- `development-modify-standard`
- `development-build-pdf-form`
- `development-change-sapscript-form`
- `development-user-exit`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `workaround-helper-class`
- `workaround-run-sequence`
- `workaround-customizing`
- `workaround-logs`
- `workaround-texts`
- `workaround-field-catalog`
- `workaround-transport-keys`
- `workaround-version-history`
- `workaround-class-enhancement`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-read-sapscript-form` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set ro --profile full`, `mcp-abap-adt-http --set ro --profile full`, `mcp-abap-adt-compact --set ro --profile full`, `mcp-abap-adt-compact-http --set ro --profile full`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`, `log`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-test-code`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-read-sapscript-form` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact --set rw --profile full`, `mcp-abap-adt-compact-http --set rw --profile full`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `package`, `service_definition`, `service_binding`, `function_module`, `behavior_implementation`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-build-alv-report`
- `development-implement-badi`
- `development-modify-standard`
- `development-build-pdf-form`
- `development-change-sapscript-form`
- `development-user-exit`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `workaround-helper-class`
- `workaround-run-sequence`
- `workaround-customizing`
- `workaround-logs`
- `workaround-texts`
- `workaround-field-catalog`
- `workaround-transport-keys`
- `workaround-version-history`
- `workaround-class-enhancement`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-read-sapscript-form` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set rw --profile tiny`, `mcp-abap-adt-http --set rw --profile tiny`

- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-build-alv-report`
- `development-implement-badi`
- `development-modify-standard`
- `development-build-pdf-form`
- `development-change-sapscript-form`
- `development-user-exit`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-read-sapscript-form` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set ro --profile tiny`, `mcp-abap-adt-http --set ro --profile tiny`

- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-test-code`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-read-sapscript-form` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set rw --profile full --allow-workaround`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `unit_test`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `function_module`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-build-alv-report`
- `development-implement-badi`
- `development-modify-standard`
- `development-build-pdf-form`
- `development-change-sapscript-form`
- `development-user-exit`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `workaround-helper-class`
- `workaround-run-sequence`
- `workaround-customizing`
- `workaround-logs`
- `workaround-texts`
- `workaround-field-catalog`
- `workaround-transport-keys`
- `workaround-version-history`
- `workaround-class-enhancement`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-logs-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-texts-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-field-catalog-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-transport-keys-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-version-history-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-class-enhancement-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-read-sapscript-form` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact --set rw --profile full --allow-workaround`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `package`, `service_definition`, `service_binding`, `function_module`, `behavior_implementation`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-build-alv-report`
- `development-implement-badi`
- `development-modify-standard`
- `development-build-pdf-form`
- `development-change-sapscript-form`
- `development-user-exit`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `workaround-helper-class`
- `workaround-run-sequence`
- `workaround-customizing`
- `workaround-logs`
- `workaround-texts`
- `workaround-field-catalog`
- `workaround-transport-keys`
- `workaround-version-history`
- `workaround-class-enhancement`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-logs-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-texts-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-field-catalog-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-transport-keys-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-version-history-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `workaround-class-enhancement-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-read-sapscript-form` - `client`: `claude`, `codex`, `antigravity`, `other`

## Cloud system (`cloud`)

### `mcp-abap-adt --set rw --profile full`, `mcp-abap-adt-http --set rw --profile full`, `mcp-abap-adt --set rw --profile full --allow-workaround`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `unit_test`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `function_module`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-implement-badi`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `workaround-helper-class`
- `workaround-run-sequence`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set ro --profile full`, `mcp-abap-adt-http --set ro --profile full`, `mcp-abap-adt-compact --set ro --profile full`, `mcp-abap-adt-compact-http --set ro --profile full`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`, `log`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-test-code`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact --set rw --profile full`, `mcp-abap-adt-compact-http --set rw --profile full`, `mcp-abap-adt-compact --set rw --profile full --allow-workaround`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `package`, `service_definition`, `service_binding`, `function_module`, `behavior_implementation`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-implement-badi`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `workaround-helper-class`
- `workaround-run-sequence`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set rw --profile tiny`, `mcp-abap-adt-http --set rw --profile tiny`

- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-implement-badi`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set ro --profile tiny`, `mcp-abap-adt-http --set ro --profile tiny`

- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-test-code`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

## No system kind stated (stdio inspection mode, an embedder that states none)

### `mcp-abap-adt --set rw --profile full`, `mcp-abap-adt-http --set rw --profile full`, `mcp-abap-adt --set rw --profile full --allow-workaround`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `unit_test`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `function_module`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-build-alv-report`
- `development-implement-badi`
- `development-modify-standard`
- `development-build-pdf-form`
- `development-change-sapscript-form`
- `development-user-exit`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `workaround-helper-class`
- `workaround-run-sequence`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set ro --profile full`, `mcp-abap-adt-http --set ro --profile full`, `mcp-abap-adt-compact --set ro --profile full`, `mcp-abap-adt-compact-http --set ro --profile full`

- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `list`, `get`, `objects`, `log`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-test-code`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-compact --set rw --profile full`, `mcp-abap-adt-compact-http --set rw --profile full`, `mcp-abap-adt-compact --set rw --profile full --allow-workaround`

- `create` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `cds_unit_test`
- `get` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `enhancement_implementation`, `enhancement_spot`
- `update` - `object_type`: `package`, `domain`, `data_element`, `table_type`, `function_group`, `table`, `structure`, `ddl`, `service_definition`, `class`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `service_binding`
- `delete` - `object_type`: `package`, `domain`, `data_element`, `table`, `structure`, `table_type`, `ddl`, `service_definition`, `service_binding`, `class`, `cds_unit_test`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `function_module`, `behavior_definition`, `behavior_implementation`, `metadata_extension`, `local_test_class`, `local_types`, `local_definitions`, `local_macros`, `unit_test`
- `activate` - `object_type`: `class`, `program`, `include`, `type_group`, `adobe_form`, `interface`, `function_group`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `package`, `service_definition`, `service_binding`, `function_module`, `behavior_implementation`
- `check` - `object_type`: `class`, `program`, `interface`, `function_group`, `function_module`, `table`, `structure`, `table_type`, `ddl`, `domain`, `data_element`, `package`, `behavior_definition`, `metadata_extension`
- `unit_test` - `object_type`: `class`, `program`, `function_group`, `function_module`, `ddl`, `package`; `include_subpackages`: `true`, `false`
- `where_used` - `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `function_module`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`, `text_elements`; `container`: `program`, `function_group`
- `transport` - `action`: `create`, `create_task`, `list`, `get`, `objects`, `log`, `add_object`, `remove_object`, `move_objects`, `sort_compress`; `object_type`: `class`, `interface`, `program`, `include`, `function_group`, `package`, `ddl`, `table`, `structure`, `table_type`, `domain`, `data_element`, `behavior_definition`, `metadata_extension`, `service_definition`, `service_binding`
- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-build-alv-report`
- `development-implement-badi`
- `development-modify-standard`
- `development-build-pdf-form`
- `development-change-sapscript-form`
- `development-user-exit`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `workaround-helper-class`
- `workaround-run-sequence`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set rw --profile tiny`, `mcp-abap-adt-http --set rw --profile tiny`

- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-write-code`
- `development-build-alv-report`
- `development-implement-badi`
- `development-modify-standard`
- `development-build-pdf-form`
- `development-change-sapscript-form`
- `development-user-exit`
- `development-build-data-model`
- `development-build-service`
- `development-test-code`
- `development-fix-findings`
- `development-prepare-transport`
- `development-restore-version`
- `development-delete-objects`
- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt --set ro --profile tiny`, `mcp-abap-adt-http --set ro --profile tiny`

- `read-code-explain-development`
- `read-code-write-specification`
- `read-code-find-business-rule`
- `read-code-find-enhancements`
- `read-code-find-authorization-checks`
- `model-trace-field`
- `model-find-reusable-api`
- `model-package-overview`
- `model-check-data`
- `changes-examine-change`
- `quality-check-quality`
- `support-analyze-dump`
- `support-analyze-execution`
- `support-analyze-failing-request`
- `support-find-message-origin`
- `support-find-missing-authorization`
- `debug-debug-program`
- `development-test-code`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`
- `analysis-explain-development-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-examine-change-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-write-specification-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `support-script-generation-script` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-where-used` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-code-facts` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analysis-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

## Legacy system (`legacy`)

### `mcp-abap-adt --set rw --profile full`, `mcp-abap-adt-http --set rw --profile full`, `mcp-abap-adt-compact --set rw --profile full`, `mcp-abap-adt-compact-http --set rw --profile full`, `mcp-abap-adt --set rw --profile tiny`, `mcp-abap-adt-http --set rw --profile tiny`, `mcp-abap-adt --set rw --profile full --allow-workaround`, `mcp-abap-adt-compact --set rw --profile full --allow-workaround`

- `development-use-abapgit`
- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`

### `mcp-abap-adt --set ro --profile full`, `mcp-abap-adt-http --set ro --profile full`, `mcp-abap-adt-compact --set ro --profile full`, `mcp-abap-adt-compact-http --set ro --profile full`, `mcp-abap-adt --set ro --profile tiny`, `mcp-abap-adt-http --set ro --profile tiny`

- `tiny-write-script`
- `tiny-write-prompt`
- `tiny-write-guide`
- `tiny-write-profile`


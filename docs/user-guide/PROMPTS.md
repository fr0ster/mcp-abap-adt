# MCP Prompts - MCP ABAP ADT Server

Generated from the prompts every binary lists (`tests/fixtures/tools/listed-prompts.json`, by `npm run docs:tools`), not from docs.

## What a prompt is

A prompt is a ready-made request the MCP client offers the user. Claude Code, in [its own words](https://code.claude.com/docs/en/mcp.md#use-mcp-prompts-as-commands), "lists each MCP prompt as `/servername:promptname (MCP)`. Typing `/mcp__servername__promptname` also runs it." For a server named `abap`, `get` is listed as `/abap:get (MCP)`, and `/mcp__abap__get class ZCL_DEMO` runs it. Other clients show prompts in their own pickers. The server answers with an instruction that names the tools to call, in order, with the arguments filled from the values the user gave. The model follows the instruction with the tools the same binary serves.

Nine operation prompts: `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`, `transport`. The object prompts take `object_type` and `name` (a function module also takes `function_group`, except in `unit_test`, whose run names the module alone and covers the ABAP Unit tests of its whole function group); `object_type`, `transport`'s `action` and `where_used`'s `container` complete in lower case and are accepted in any case. Each binary lists the prompts its tools serve, and the `object_type` values its tools serve on the system kind. Seven analytics prompts, one per analytics script of the library, follow them ([Analytics prompts](#analytics-prompts)).

## Autocompletion

A client that supports MCP completion (`completion/complete`) completes a prompt's closed arguments with exactly what this binary serves, matching what the user typed without regard to case:

- `object_type` (every object prompt, `unit_test`, `where_used`): the values this binary's tools serve on the system kind, after applying the tool policy, in lower case.
- `transport` `action`: the actions this binary serves.
- `transport` `object_type`: the transport object types, when the action given takes one (or no action is given yet).
- `where_used` `container`: the values the where-used tool lists, while the `object_type` given so far is `text_elements` or none is given yet.
- `unit_test` `include_subpackages`: `true`, `false`.
- `client` (every analytics prompt): `claude`, `codex`, `antigravity`, `other`.

A client without completion reads the same values in the argument's description: each closed argument's description is a short sentence followed by exactly the values its completion offers, from the one list both are built from, e.g. `What to do with transport requests: create, create_task, list, …`. The `transport` `object_type` description names the actions that read it. A prompt's own description states what it does; the tools it asks the model to call are named in its instruction and on the tool pages.

The lists per binary and kind below are these completions.

## Refusal

`object_type` (every object prompt, `unit_test`, `where_used`) and the `transport` `action` are optional, so a client that checks required arguments itself (Claude Code's slash command, whose hint shows argument names only) still sends the call. When every other required argument is given (`name` on the object prompts, `unit_test` and `where_used`), a `prompts/get` without one, or with a value the binary does not serve (unknown, not served on the system kind, or denied), is answered with no error and no call: one line naming the argument and listing the values it takes — the same list as its completion and its description — and telling the model to ask the user, e.g. `No action was given. The transport prompt takes: create, create_task, list, get, objects, log, add_object, remove_object, move_objects, sort_compress. Ask the user which one they want, then call it again.` or `The object_type "<value>" is not served by this server. The <prompt> prompt takes: <list>. Ask the user which one they want, then call it again.`

Every other refusal is the protocol's invalid-params error, with no instruction. A required argument that is absent (`name` included, so `get` with `{}` or with only an unserved `object_type`) is refused by the MCP SDK's argument check before the prompt runs; one that is blank: `<prompt>: <argument> is required.` A `transport` `object_type` the transport object types do not hold: `transport: object_type "<value>" is not served by this server; it serves <list>.` A `function_group` given for an `object_type` whose steps read none: `<prompt>: function_group is read with object_type function_module only.`.

A prompt lists only the `object_type` values supported by tools available under the [tool policy](ACCESS_RESTRICTIONS.md). A prompt with no supported values is omitted.

## Analytics prompts

One prompt per analytics use case of the library (`mcp-abap://library/analytics/<name>.js`), each a simple way to start the work, with two routes where the binary serves both: **partial reads** through the binary's own tools — the outline first, then only the parts the question needs (core: `GetObjectOutline`, `GetSourcePart`, `GetWhereUsed`, `GetPackageContents`, …; compact: `HandlerGetPartial`, `HandlerGet`, `HandlerSystem` `where_used` / `search_source`) — for a bounded question, and the **library script**, run by its URI (`RunScript`, compact `HandlerScriptRun`) with the arguments the user gave, when the work spans many objects; after the run, whoever needs what it stored (the model, or a subagent it handed the reading to) reads it from the run's index with `ListResources` and `ReadResource`. Every text asks the model to say why it takes each step. The tiny binaries offer the script route alone (their model has no partial-read tools). Nothing switched off is shown: a route is left out where a tool it names is denied, the script route where the run tool is denied or the library is off (`--script-library` false); a use case with no route left is not listed, and `prompts/get` answers not found. With the partial reads alone a prompt carries that route's own description and only the arguments a user supplies — no corpus index, corpus unit or development URI, which only a script produces —, and a use case that requires such an input (`analytics-call-graph`, `analytics-dependency-graph`, `analytics-excerpt`) is not listed; with both routes the description names both and each argument only the script reads is marked `Script route only:`. A prompt's arguments are `client` first (with the script route only; so a client passing arguments by position reaches it), then its script's `@input` members, the required ones before the optional ones (an argument whose type is not a string is written as JSON, e.g. `["ZCL_A","ZCL_B"]`; one that is not JSON is refused `<prompt>: <argument> is written as JSON.`). A long run is launched as the client runs one ([Long script runs](CLIENT_CONFIGURATION.md#long-script-runs)); `client` picks that paragraph, and the four texts of a prompt differ in it alone. A subagent calls from the main agent's session: on stdio through the same server connection; over Streamable HTTP it is handed the long session's `state_handle` (or the `x-mcp-state-handle` header), so the run and the resources it stores live in that session. The four `client` values:

- `claude`: the run call is made once; where Claude Code asks for background tasks it comes back as an MCP task the client follows, and the model reads what the run stored and reports when the task completes.
- `codex`: the run call is handed to a subagent, which makes the one waiting call, does the reading it was asked to do and returns the run's answer as it came (the index URI, each stored resource with its URI and one-line description, `next`), and the model goes on; Codex needs `[agents] enabled = true` and the server's `tool_timeout_sec` above the run time.
- `antigravity`: the run call is handed to a subagent (`invoke_subagent`), which makes the one waiting call, does the reading it was asked to do and returns the run's answer as it came (the index URI, each stored resource with its URI and one-line description, `next`); the server's `timeoutSeconds` must be above the run time.
- `other`: the run call is one waiting call, bounded by the client's per-tool time limit; work that may take longer is split into smaller runs that each fit.

Any other value is refused `<prompt>: client is one of claude, codex, antigravity, other.`

### `analytics-corpus`

Partial reads: Reads the ABAP code of a package, a transport, a list of objects or what a root object calls, in parts: each outline first, then only the units the question needs. Library script: Reads ABAP code unit by unit — from a root object, a package, a transport, a list of objects or a development; stores it in session resources and returns the URIs of the index, its overview and the dynamic-call candidates.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `package`: With package: the package whose objects are read (the mode: give package, objects, transport, root or development).
- `objects`: With objects: the objects to read, each { type, name }: type CLAS, INTF, PROG or FUGR (or CLAS/OC, INTF/OI, PROG/P, FUGR/F).
- `transport`: With transport: a transport request (or task): its objects are the corpus — one development. An entry for a part of a class reads the class; one for a function module, its function group.
- `root`: With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (function modules with their group, PERFORM … IN PROGRAM, SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step only, its outline alone, and not followed. A standard root (no namespace) has no development of its own unless packages, namespace or development say otherwise: the walk reads the root, its logical database and what the root calls, each whole; what the logical database calls is one step outside, as outlines; what the called objects call is not read.
- `development`: Script route only: With development: the URI of a development (development.js's development_uri, or a corpus index with one). Alone: its objects are the corpus, with its modifications and enhancements. With root: the development the walk stays in — or a scope (packages, transports, namespace) in its place. An object is inside when its package is in the hierarchy, or when it is in one of the requests and in the namespace.
- `packages`: With root and a scope: the development's packages, each with its subpackages (default the root's main package; none for a standard root).
- `transports`: With root and a scope: the development's transport requests (default those in the root's version history, where the set reads one).
- `namespace`: With root and a scope: the development's namespace (default the root's: /NS/, Z or Y; none for standard).
- `depth`: With root: at most this many hops of references (0 reads the root alone); absent, the walk goes on inside the development until it finds no new object (for a standard root: the root, its logical database and what the root calls, and what the logical database calls as outlines).
- `subpackages`: With package: read its subpackages' objects too (default false).
- `name`: Script route only: The corpus's name, which starts the description of its index, candidates and graphs (default DEVC <package>, or the first object).

### `analytics-impact`

Partial reads: Finds what uses the given objects, from their where-used lists, and reads each use where it is. Library script: Reverse dependency graph of a corpus or targets: what uses them, with call sites; stores it in a session resource, returns its URI.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index`: Script route only: With index: the URI of a corpus index (index_uri): the classes, interfaces, programs and function groups' function modules of its development are the targets (a standard object it read only to explain them — called, or an outline one step outside — is not). Give this or targets.
- `targets`: With targets: the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search).
- `development`: Script route only: The URI of the development the walk stays in (development.js's development_uri, or a corpus index with one); default the index's, else the one around the first target, from packages, transports and namespace — the scope, given in its place. A user inside it is followed to the closure; a user outside it is shown with its call site, and its own users are not searched.
- `packages`: With a scope: the development's packages, each with its subpackages (default the first target's main package; none for a standard target).
- `transports`: With a scope: the development's transport requests (default those in the first target's version history, where the set reads one).
- `namespace`: With a scope: the development's namespace (default the first target's).
- `depth`: At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed).

### `analytics-development`

Partial reads: Finds what belongs to a development: its packages and their objects, its transport requests and their objects, and the requests in an object’s version history. Library script: Computes a development (packages, namespace, transports, members) from a root or packages; stores it in a session resource, returns its URI.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `root`: With root: the object the development is around, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module); give this or packages.
- `packages`: With packages (or beside root): the development's packages, each with its subpackages (default the root's main package; none for a standard root: SAP's packages are no development).
- `transports`: The development's transport requests (default those in the root's version history, where the set reads one).
- `namespace`: The development's namespace (default the root's: /NS/, Z or Y; none for standard).
- `name`: Script route only: The development's name, which starts its resource's description (default the root, else the first package).

### `analytics-call-graph`

Partial reads: Follows the calls of a program or class from its entry points, unit by unit. Library script: Builds the call graph of a corpus: which unit calls which; stores it in session resources and returns the URIs of the graph and its overview, with counts.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): Script route only: The URI of the corpus index the corpus script answered (index_uri).
- `development`: Script route only: The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark.

### `analytics-dependency-graph`

Partial reads: Finds which objects an object uses and which use it, from its outline and where-used list. Library script: Builds the dependency graph of a corpus: which object uses which; stores it in a session resource and returns its URI, with counts.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): Script route only: The URI of the corpus index the corpus script answered (index_uri).
- `development`: Script route only: The URI of a development (development.js's development_uri): each node is marked in_development by it rather than by the index; a modification or an enhancement keeps the corpus's mark.

### `analytics-excerpt`

Partial reads: Reads lines of code by unit or line range, and finds the lines that hold a text. Library script: Excerpts a corpus's stored code by unit, include, line range or text, from the stored resources alone; stores them in a session resource, returns its URI.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `index` (required): Script route only: The URI of the corpus index the corpus script answered (index_uri).
- `take` (required): Script route only: What to take, each { unit, include, from, to, pattern }, all optional but one: unit, a unit's id as the corpus names it (`CLAS <class> / method <method>`); include, an include's name or URI; from and to, the first and last line — of the unit, or of the include; pattern, a text a line must hold, case ignored.
- `format`: Script route only: How the excerpts resource is written: json (the default) or lines — plain text, each excerpt a line `# <unit>` and then one line per line taken, `<INCLUDE>:<line> <text>` (`+<unit line> <text>` where no include is known), the shortest form to read or quote.

### `analytics-classes`

Partial reads: Reads classes in parts: each outline first, then only the methods and local classes the question needs. Library script: Reads classes, each structured; stores them in session resources and returns the URIs written, what each holds, and the next steps.

- `client` (required): The MCP client that runs the prompt, which decides how the long run is launched: claude, codex, antigravity, other.
- `classes` (required): The class names to read, as an array of names.
- `name`: Script route only: The name of the set, which starts the description of its index (default CLAS <first class> and N more).

`prompts: false` on `BaseMcpServer` lists none; `registerAbapPrompts(server, registry)` adds them to a plain registration ([HANDLER_EXPORTER.md](../architecture/HANDLER_EXPORTER.md)).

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
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-tiny`, `mcp-abap-adt-tiny-http`, `mcp-abap-adt-tiny-ro`, `mcp-abap-adt-tiny-http-ro`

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
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-tiny`, `mcp-abap-adt-tiny-http`, `mcp-abap-adt-tiny-ro`, `mcp-abap-adt-tiny-http-ro`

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
- `analytics-corpus` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-impact` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-development` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-call-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-dependency-graph` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-excerpt` - `client`: `claude`, `codex`, `antigravity`, `other`
- `analytics-classes` - `client`: `claude`, `codex`, `antigravity`, `other`

### `mcp-abap-adt-tiny`, `mcp-abap-adt-tiny-http`, `mcp-abap-adt-tiny-ro`, `mcp-abap-adt-tiny-http-ro`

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


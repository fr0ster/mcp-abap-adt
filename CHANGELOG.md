# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] - 2026-12-17

### Added

- **Compact repository reads and version history** (2026-12-19). `HandlerRepository` exposes repository walks, object descriptions, inactive objects, transaction properties and type information. `HandlerVersionHistory` lists, reads and compares historical versions, including enhancements. See [Compact repository reads](docs/user-guide/COMPACT_REPOSITORY_READS.md).

- **`FindTool` finds compact modes** (2026-12-19): a query such as `FORM_BODY`, `node_structure` or `enable_only_types` matches the compact tool whose registered schema offers that mode. Its card names the mode in `route` and answers the advice and hint of the group the mode belongs to. A mode the access restrictions or the profile leave out is not found; one only a script may use is marked `script_only`. See [Guides and library](docs/user-guide/GUIDES_AND_LIBRARY.md).
- Compact `HandlerGet` reads active enhancement bindings of programs, includes, classes and function groups, with optional multiple hosts or nested includes. It reads named source-code implementations and BAdI enhancement spot metadata. At terse detail, `structuredContent` carries the exact text answer. See [Enhancements in Compact](docs/user-guide/HANDLERS_MANAGEMENT.md#enhancements-in-compact). (2026-12-19)

- **MCP client hints in the guides** (2026-12-17). The guide index and server instructions point to pages for Codex, Claude Code and Antigravity. Each page records the relevant client settings or observed answer-size behavior. See [Client configuration](docs/user-guide/CLIENT_CONFIGURATION.md#client-hints).

- **Four task guides, prompts and profiles** (2026-12-17). Data and customizing covers field definitions, lineage and client-dependent values. Authorization analysis covers ABAP checks and CDS access controls and identifies the evidence needed to confirm effective access. Quality and readiness covers ATC and triage for migration and clean-core assessments. Transport preparation covers requests, tasks, object lists and customizing keys. The twelve task profiles ship alongside the script-generation guide and prompt. See [Tool profiles](docs/user-guide/ACCESS_RESTRICTIONS.md#tool-profiles).

- **Local and test class methods; an interface method's declaration; a shared group include** (2026-12-17, owner-approved fix wave after the E19 measurement). `ListClassMethods` lists the methods by class — the class's own first, then each local and test class with its includes (`/UI2/CL_JSON`: 106 methods in 5 classes, against 36) — and `GetMethodSignature` / `GetMethodBody` (compact `METHOD_DEFINITION` / `METHOD_BODY`) take `local_class`; an interface method's signature (`IF~M`, a global interface) is read from the interface that declares it, its terse head naming `INTF/OI` and the interface. A function group whose first include is used in several main programs (SAP `422`, SALV's LSALVD01) has its outline read from its TOP include instead of failing whole — only for the group's own includes.
- **Granular reads: a unit by name, and the units' names first** (2026-12-17, owner-approved, granular reads spec decision 1; the bench's direct replay the same day: the outline's parts view of a large report is 73 KB of text, 55 % of it refs, where names with their lines are about 2 KB). Eleven read-only tools on core and core read-only (and their Streamable HTTP twins), on premise and on ABAP Cloud, thin wrappers over the source-parts reads — no new SAP access path: `ListClassMethods` (the methods by class — see the entry above — each with its declaration's and implementation's first and last line, from the class's outline alone), `GetClassDefinition`, `GetMethodSignature`, `GetMethodBody`; `ListProgramEvents`, `ListProgramForms` (each event block or form grouped by include, its first and last line; a repeated event name with its occurrence, an abbreviated one with the `header` it stands for), `GetProgramMain` (the main source as SAP holds it, its `INCLUDE` statements not expanded, with its include, `source_hash` and `etag`), `GetEventBody`, `GetFormBody`; `GetFunctionModuleSignature` (the `FUNCTION` statement to its period — the parameters SAP serves inside it — and any `*"` interface comment after it), `GetFunctionModuleBody`. A list answers names and lines only — no ref, no address, no interface text — and a unit read answers as `GetSourcePart` answers one part (at the default `detail: terse` its head line — include, lines, `source_hash`, what `UpdateSourcePart` takes — then its lines; see Changed); an unknown name is `not_found`, the call's error. A unit read takes `start_line` / `end_line` in the include's numbering, as the list gives them, inside the unit (`range_outside` otherwise), so a long event block is read in a range. A method read fixes its side; an event read takes `occurrence` and `include` for a repeated name. Their structured content is their text's object (the size guard's cases).
- **Compact `HandlerGetPartial` `read` and `list`** (2026-12-17, owner-approved, decision 2): `read` — `CLASS_DEFINITION`, `METHOD_DEFINITION`, `METHOD_BODY` of a `CLASS`; `MAIN_PROGRAM`, `EVENT_BODY`, `FORM_BODY` of a `PROGRAM`; `FUNCTION_MODULE_SIGNATURE`, `FUNCTION_MODULE_BODY` of a `FUNCTION_MODULE`, or of a `FUNCTION_GROUP` with `name` the module — with `name` (and `occurrence` and `include` for an event), the server building the address; `start_line` / `end_line` count from the element with `targets` and are include lines with `read`; `list` — `METHODS` of a `CLASS`, `EVENTS` and `FORMS` of a `PROGRAM`. Each answers exactly what its core tool answers (operation `read` / `list` in the structured answer); an unknown value, a value of another type, a missing or extra `name`, and `read` or `list` beside targets, a view, filters or pagination are refused by the schema before any request.

- **The support use case `script-generation`: writing a script of your own** (2026-12-16, owner): `mcp-abap://guide/usecase/support/script-generation`, for work no library script does. Its steps: look for a library script first in the catalogs and run one that fits; find the tools a script needs with the tool search (a script reaches every tool the server was started with, whatever the model's profile); compose library scripts by running them from the script by URI, named in its header's `@runs`; make independent reads together, within `mcp.parallelCalls`; store each result in a named resource and return their list; keep each run within the client's limit for one call, splitting work into stages, and follow a run started without waiting by its handle, stopping it when no longer needed; try a small input first. Its profile `support/script-generation` grants the guide, session, store and run tools alone, on core, compact, tiny and tiny-http: under it the model holds no ABAP tool, and its scripts reach every SAP tool the server allows (a profile decides the model's list alone). Its prompt `support-script-generation-script` (core, compact, tiny) is a scripts prompt with no library script — the page's steps, `client` first — whose notes carry lib's new script-run paragraph for that client (`scriptRunParagraph`, the prompt kit's `scriptRun`): one long run as an MCP task on Claude Code, stages within `tool_timeout_sec` on Codex or `timeoutSeconds` on Antigravity, else stages within the client's per-tool limit. The guides' pages gain a link `{ library: true }` (served where the script library lists a catalog), and a profile no longer repeats a page tool the guide, house or run tools already grant.

- **`UseProfile` on Streamable HTTP says what a client sees** (2026-12-16, owner, after the HTTP client probe: no client sends `x-mcp-state-handle` on its own `tools/list` or listen, so Claude Code and Codex keep their list and refuse the added tools, and agy reaches them through `call_mcp_tool` with the `state_handle`): on HTTP only, the tool's description says that the switch belongs to the long session and the client's own tool list stays as it was at the start (it names no route: it is built once and outlives every switch); its answer (`if_not_offered`) and `choose-profile`'s switch line, computed at the switch, say that the switched tools are reached by calls carrying the long session's `state_handle` — from a script with `mcp.call` (named only where the model has the run tool) or by a client that calls tools by name —, and that other clients are started with `--profile <name>`. The stdio texts are unchanged. See [which clients follow a switch](docs/user-guide/CLIENT_CONFIGURATION.md#which-clients-follow-a-profile-switch).
- **`GetObjectOutline` says how to read the least that answers** (2026-12-16, owner-approved, from the release-gate matrix 2: models read `RFBILA00` with `view: "parts"` — 160–300 KB — or `detail: "medium"` — 224 KB, the full outline —, and never `view: "kinds"`): the tool's note now says to start with view `kinds` (counts by type and include) or the default outline, then list only the types needed with view `parts` and `element_types`, `element_name` or `parent`; that a view always answers terse, so `detail` applies to the default outline alone, where `medium` answers the full outline. The `view` field says the same, and the guides carry the order: the `GetObjectOutline` advice line of the tool hints (`program-include`, `class-interface`, `function`) and the explain-report use case's structure step. Words only: what the tool answers is unchanged.
- **A subagent route in the analytics tools prompts, for Codex and Antigravity** (2026-12-16, owner-approved): `analytics-explain-report`, `analytics-change-impact`, `analytics-find-usages` and `analytics-document-development` take `client` first (required; `claude`, `codex`, `antigravity`, `other`, completed like the scripts prompts'). For `codex` and `antigravity` the text adds one paragraph: the main agent determines the corpus (which objects), hands the reading of its object groups to subagents — Codex's subagents (`[agents] enabled = true`), Antigravity's `invoke_subagent` — that work in the same session (the same server connection on stdio; the long session's `state_handle` on Streamable HTTP), each returning its findings with the exact evidence lines (object, line, a short excerpt), never a retelling; the main agent composes the report from those and reads more only for a gap. For `claude` and `other` the text is unchanged; the paragraph names no script, and no scripts prompt carries it. lib: `subagentRouteParagraph(client, stateHandle)`, and the prompt kit's `readingClientArgument()` and `subagentRoute(client)`. See [the prompt catalog](docs/user-guide/PROMPTS.md#the-prompt-catalog).
- **`UseProfile`: the model switches its tool profile at run time, within what the restrictions allow** (2026-12-16, owner-approved design after the `spike/use-profile` probe; the bound and the Codex route settled by the owner the same day): every binary — core, compact, tiny, their read-only and Streamable HTTP twins — serves `UseProfile { name }` beside the session and store tools, and the prompt `choose-profile` (no argument) beside it. A switch serves the model exactly what a start with `--profile <name>` serves (the profile's tools with their narrowed values, the guide tools `FindTool` / `FindGuide` / `ReadGuide` from the view now, the page's prompts), never more than the restrictions allow (and the binary's own set: tiny's ceiling, `-ro`): `--profile` is only where the model starts, never a bound, so a model started small switches up to a bigger profile. One `notifications/tools/list_changed` per switch, and one `notifications/prompts/list_changed` where the prompts changed; none for a switch to the profile served now. Scripts keep the launch's view (`restrictions` and the binary's set, never a profile) and never reach `UseProfile`. stdio: the switch is the server instance's; Streamable HTTP: the long session's, by its `state_handle` (outside one the tool answers that a switch needs one; a handle naming no open long session of the instance — unknown, ended, another's — is `state is not available`, alike). The answer lists the tools served now and what to do where the client did not reload its list: call them inside a script with `mcp.call` (named only where the model is served the run tool) or start with `--profile <name>`, and `FindTool`, which follows the switch. On the 2026-07-28 era the change goes on the client's `subscriptions/listen` stream and the answer waits — no timer — for the client's re-list or its next request, whichever comes first; with no listen it answers at once. `choose-profile` lists the profiles `UseProfile` takes by group with each page's purpose, and has the agent ask the group (no task yet) or offer two or three that fit the task, always with "something else", switching only after the user chose. Claude Code and agy reload their tools (measured 2026-12-16); Codex 0.177.4 sends `server/discover` first even with `mcp_2026_07_28 = false` and on the 2026-07-28 era never opens `subscriptions/listen` (openai/codex#62681, open as of 2026-12-16), so a switch reaches it only with its under-development `mcp_tool_list_changed = true` **and** the server on `--protocol legacy` — otherwise `--profile`. Embedders: `BaseMcpServer`'s `profileSwitch` (`profileSwitchOf` from `@mcp-abap-adt/lib/tool-set`), `useProfile(name)`, `onListChanged(listener)`. See [Switching the profile at run time](docs/user-guide/ACCESS_RESTRICTIONS.md#switching-the-profile-at-run-time-useprofile), [`choose-profile`](docs/user-guide/PROMPTS.md#choose-profile) and [which clients follow a switch](docs/user-guide/CLIENT_CONFIGURATION.md#which-clients-follow-a-profile-switch).
- **The 2026-07-28 listen stream is served** (2026-12-16): `subscriptions/listen` on stdio, and on Streamable HTTP as a POST naming a long session in `x-mcp-state-handle` (an SSE stream): acknowledged (`notifications/subscriptions/acknowledged` with the part of its filter the server delivers, stamped `io.modelcontextprotocol/subscriptionId`), held open, each list change it asked for sent stamped with its id, ended by the client's cancel (or closing the stream) and closed with its empty result at the shutdown (HTTP: also when its long session ends). A listen with no `notifications` is `-32602`; one the server delivers nothing for is acknowledged and closed at once. On stdio an `initialize` after `server/discover` — a client whose discover probe gave up and fell back — pins the connection again to the client's earlier era, so its notifications reach it (a held answer sent, the listens dropped); a `server/discover` alone keeps 2026-07-28, and a Streamable HTTP 2026-07-28 POST is never re-pinned.
- **Named tool profiles: `--profile <name>` serves only the tools one use case needs** (2026-12-16, owner; named tool profiles design): `--profile` / `MCP_PROFILE` / YAML `profile` in every binary's table; YAML `profiles` holds the config file's own, each `allow-actions` and `deny-actions` in the grammar of its `restrictions` list (a `script-only-actions` key is refused: owner, 2026-12-16, below). Shipped: one profile per use-case and workaround guide page (`analytics/explain-report`, …, `workaround/class-enhancement`), on core, compact and tiny, derived at start from the page alone (its primary use case: a linked workaround or use case is not followed) — its tool links and the tools of the hints it links (compact: `Tool.value`, never a whole `HandlerGet`), the guide and resource tools, the session and store tools the set serves (`SessionOpen` / `SessionClose` / `HandlerSession`, `WriteResource`, `WriteScript`, `DiscardResource`), and where it has a scripts route the run tools; on tiny the model ceiling whole. **A profile decides the model's tool list alone** (owner, 2026-12-16), at a start with `--profile` and after `UseProfile` alike: a script's view is the launch's bound — `restrictions` and the binary's set (`-ro`, tiny's whole core set behind its ceiling) —, never the profile, so under `--profile support/script-generation` the model holds no ABAP tool and its scripts reach every SAP tool the server allows; a profile holds no script-only list. A profile only narrows: the model's list is (set ∩ profile) under the ordinary restrictions, and a denied tool stays denied to the model and to scripts. Under a profile the prompt catalog lists only the page's prompts (the operation prompts follow `--tool-prompts`). An unknown name, a profile that leaves the set no tool, or a config-file profile named like a shipped one stops the start. `tools/list` on stdio: core 451 KB → 106 KB (`analytics/explain-report`, 75 tools) / 28 KB (`workaround/class-enhancement`); compact 159 KB → 53 KB (21 tools) / 28 KB. Embedders: `HandlerExporter`'s `profile` option, `toolProfileOf`; the guides' `shippedProfiles`. See [Tool profiles](docs/user-guide/ACCESS_RESTRICTIONS.md#tool-profiles)
- **A workaround page for reading a class enhancement, with its catalog prompts** (2026-12-16, owner): `mcp-abap://guide/workaround/class-enhancement` says why ADT does not read a class enhancement's code — its ENHO/XH object is listed (package, where-used, search, object properties) but a read of it fails (500, or 406 for every content type), it serves no source and the class's enhancement list answers none (measured on premise, 2026-12-16) — where the code is (its …E, …EIMP and …EMnnn includes) and how the `workaround/read-class-enhancement.js` library script reads it (`TRDIR`, `READ REPORT`, and `ENHOBJ` with `ENHHEADER`, tool `CLASENH`, from a class). Two catalog prompts, on premise only (the script's `@kind onprem`): `workaround-class-enhancement` (the tools route through a helper class, core and compact) and `workaround-class-enhancement-script` (core, compact, tiny; `client`, then `enhancement` or `class`, `package`, `transport`). See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md) and [MCP Prompts](docs/user-guide/PROMPTS.md#the-prompt-catalog).

- **The prompt catalog: a prompt per use case and subgroup, from the guides** (2026-12-15, owner; prompt catalog spec §6): the guides provider offers MCP prompts (`ResourceProvider.prompts`), registered after lib's nine operation prompts, from one table of rows over the guide pages. **Tools** prompts, `<group>-<page>` on core and compact — the ten use cases (`analytics-explain-report`, `analytics-change-impact`, `analytics-find-usages`, `analytics-document-development`, `development-change-activate`, `development-create-rap`, `development-run-class-or-fm`, `support-debug`, `support-dump-analysis`, `support-trace-profile`) and the eight workarounds (`workaround-helper-class`, …, `workaround-version-history`): the page's steps with only the tools the model calls itself and no library script, one argument per page in the page's own words (`program`, `object` and `object_type`, `package` or `transport`, `dump_id`, …), never a script's (`index`, `development`, `name`, `take`, `format`). **Scripts** prompts on core, compact and tiny: `<group>-<page>-script`, one run of the page's library script — the four analytics use cases their composing script, listed only where a script may run scripts; `logs`, `texts`, `field-catalog`, `transport-keys` and `version-history` their first workaround script — and the seven per-script prompts `analytics-corpus`, …, `analytics-classes`; each takes `client` first (claude, codex, antigravity, other: the launch paragraph alone differs), then its script's `@input` members as the header writes them. Nothing switched off is shown: a row is listed only where the page, the row's requirements and (scripts) its script and a run by URI are served; the workaround rows whose function modules were checked on premise only (`customizing`, `logs`, `texts`, `field-catalog`, `transport-keys`, `version-history`) need the stated kind `onprem` (legacy reads as on premise); the `-ro` sets list no workaround. Without the guides (`--guides off`, a plain registration, an embedder without the guides provider) only the operation prompts are listed. See [MCP Prompts](docs/user-guide/PROMPTS.md#the-prompt-catalog).
- **One composing analytics script per use case** (2026-12-15, owner; prompt catalog spec §6, decision 7): `analytics/explain-report.js` (`root`: `corpus`, then `call-graph` and `dependency-graph` on its index), `change-impact.js` (`root`, `depth`: `corpus`, then `impact` on its index), `find-usages.js` (`targets`: `impact` with `depth: 1`) and `document-development.js` (`packages`, `transports`: `development`, `corpus` on it, then the two graphs), core and compact. Each runs the scripts it composes by their URI, one level down (`RunScript`, compact `HandlerScriptRun`) — one launch, one run —, declares them with `@runs` (so it is listed only where a script may run a script), writes the record of its runs to one resource and answers every URI the runs gave (`index_uri`, `overview_uri`, `candidates_uri`, the graphs', `development_uri`), each run's counts, `runs_uri`, `system`, and `stored_in` / `resources` / `next` (the runs' reads and `excerpt` with the index filled in); no source text. A run refused or not finished ends it with that run's error as JSON naming the inner script (`{ script, state, error }`). `document-development` takes `packages` (required): `development` refuses a run without a root or packages; its `transports` are passed only where given and none are defaulted (a packages-only development reads no version history, in either set). See [the library's README](script-library/README.md#what-a-script-answers) and [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#analytics).
- **`--guides on|off`** (2026-12-15, owner, for the release-gate matrix's guides-off arm): `--guides` / `MCP_GUIDES` / YAML `guides.enabled`, `on` by default, in every binary's table (stdio and Streamable HTTP; core, compact, tiny and their `-ro` ones), read like `--script-library`: CLI over environment over YAML, `on`/`off`/`true`/`false` in any case, any other value stops the start in fixed words (`Invalid --guides: must be on, off, true or false`), the value not repeated. `off` hides the guides entirely: `FindGuide`, `ReadGuide` and `FindTool` are not listed, no `mcp-abap://guide/…` resource is listed or read (a guide URI answers `resource_not_available`), and the instructions, tool descriptions and prompts name no guide — the launchers register no guides provider, and every guide pointer comes from it. Independent of `--script-library`. The library's use texts no longer name the guides (the `workaround` catalog read "the way the workaround guides describe", the `support` one "the guides' support use cases"): with the guides off no body names one, and with them on those two catalog sentences are shorter. Served, the instructions, the tool and resource lists and every description are byte for byte what they were (`guidesSwitch.test.ts` against `tests/fixtures/guides/guides-on.json`, recorded before the switch).
- **Analytics prompts, one per use case, with a `client` argument** (2026-12-15, owner): seven MCP prompts — `analytics-corpus`, `analytics-impact`, `analytics-development`, `analytics-call-graph`, `analytics-dependency-graph`, `analytics-excerpt`, `analytics-classes` — each a simple start of the work with two routes where the binary serves both: partial reads through the set's own tools (core `GetObjectOutline`, `GetSourcePart`, `GetWhereUsed`, `GetPackageContents`, …; compact `HandlerGetPartial`, `HandlerGet`, `HandlerSystem`) for a bounded question, and the library script run by its URI (`mcp-abap://library/analytics/<name>.js`, `RunScript` on core and tiny, `HandlerScriptRun` on compact) when the work spans many objects; after the run, whoever needs what it stored reads it from the run's index (`ListResources`, `ReadResource`); every text asks the model to say why it takes each step. Tiny offers the script route alone. Nothing switched off is shown: a route is left out where a tool it names is denied, the script route where the run tool is denied or the library is off; a use case with no route left is not listed and `prompts/get` answers not found. With the partial reads alone a prompt carries that route's own description and only the arguments a user supplies (no corpus index, corpus unit or development URI, which only a script produces), and a use case requiring such an input (call-graph, dependency-graph, excerpt) is not listed; with both routes the description names both and each script-only argument is marked `Script route only:`. On compact a route is shown only where `HandlerGet` lists the part it names (`contents`). A prompt's arguments are `client` first (with the script route only, reachable by position), then its script's `@input` members, required before optional, name, required flag and description as the header writes them (a non-string one written as JSON, else refused `<prompt>: <argument> is written as JSON.`); `client` — `claude`, `codex`, `antigravity` or `other`, completed by prefix, anything else refused `<prompt>: client is one of claude, codex, antigravity, other.` — picks the one paragraph a prompt's four texts differ in, how the long run is launched: `claude` one call that, where Claude Code asks for background tasks, comes back as an MCP task the client follows, the stored resources read and the result reported when the task completes; `codex` the call handed to a subagent (`[agents] enabled = true`, the server's `tool_timeout_sec` above the run time) that runs the script, does the reading it was asked to do and returns the run's answer as it came — the index URI, each stored resource with its URI and one-line description, `next` — so whoever needs the resources knows them, while the model goes on; `antigravity` the same through `invoke_subagent` (`timeoutSeconds` above the run time); `other` one waiting call, the work split into runs that fit the client's per-tool limit. The subagent calls from the main agent's session: on stdio the same server connection, over Streamable HTTP the long session's `state_handle` it is handed. lib: `PromptName` takes the seven names; `PromptSource.servedScripts` (the URIs the providers' `scriptInterfaces` serve in the instance's view; `promptSourceOf` takes it, default none), so a plain registration (`registerAbapPrompts`) offers no script route. See [MCP Prompts](docs/user-guide/PROMPTS.md#analytics-prompts).
- **The run tools name the task route** (2026-12-15, owner): the descriptions of `RunScript` and `HandlerScriptRun`, their `wait` field and the scripts guide (for the single-run tool only) say that where the client asks for background tasks, a run started with `wait` absent or true comes back as a task the client follows, and otherwise the call waits; every eligible call is a task, not only a long one. `RunScripts` and `HandlerScriptRuns` keep their text. [Client configuration](docs/user-guide/CLIENT_CONFIGURATION.md#long-script-runs) says which client versions run a call as a task and keeps the subagent route for the others.
- **MCP protocol 2026-07-28 over Streamable HTTP, and script runs as tasks there** (2026-12-15, owner): the Streamable HTTP binaries decide the era per POST from its body — `server/discover`, or a `_meta` claim of a protocol version, is the 2026-07-28 era; everything else is served exactly as before, byte for byte. A claim of another version is answered `-32022` in band (HTTP `200`, before any header is read); a JSON-RPC batch holding a 2026-07-28 request is `400` `-32600`; `GET` stays `405`. A 2026-07-28 request needs `MCP-Protocol-Version: 2026-07-28`, `Mcp-Method` equal to its method and `Mcp-Name` equal to its `params.name`, `params.uri` or `params.taskId` (plain or as a `=?base64?…?=` sentinel); a fault is `400` `-32020` in fixed words that echo nothing sent. `server/discover` answers without `x-sap-*` headers, from a fresh instance built like a call's, so it states what `initialize` states; every other 2026-07-28 request is served through the pool as before, its result stamped as on stdio. `RunScript` / `HandlerScriptRun` naming the tasks extension become tasks inside a long session only (outside one: `long_session_required`, no task); `tasks/get`, `tasks/cancel` and `tasks/update` carry the task id alone — the run's handle, a bearer value like `state_handle` — routed to the long session that started it and checked by it alone: no caller fingerprint, no `x-sap-*` header, no SAP call; an unknown task and a task of a closed session answer the same `-32602`. A `tasks/get` counts as a call for the idle bound and never waits for the session's call in flight. A task's route goes with its run's discard and with its session. `--protocol legacy` serves every POST as before (a 2026-07-28 request meets the SDK transport's own `400`). lib: `ScriptRunOwner.onDiscard`. A method the server does not implement (`subscriptions/listen` among them) is `404` with `-32601`, as the binding page requires; `ping` needs no `x-sap-*` header, as on the earlier eras; during the shutdown `server/discover` and `tasks/*` are answered `503` like every other POST. One difference from the 2026-07-28 binding page: an unsupported version is answered in band (`200`, as decided for 26.6.0) where the page says `400`. See [client configuration](docs/user-guide/CLIENT_CONFIGURATION.md#the-2026-07-28-era-over-streamable-http) and [Script runs](docs/user-guide/SCRIPT_RUNS.md#a-run-as-a-task).
- **`RunScript` and `HandlerScriptRun` as MCP tasks on stdio** (2026-12-15, owner): a 2026-07-28 request that names the tasks extension (`io.modelcontextprotocol/tasks`) in its `_meta` client capabilities starts its run as `wait: false` does and is answered as a task — `{ resultType: "task", taskId, status: "working", createdAt, lastUpdatedAt, ttlMs: null, pollIntervalMs: 10000 }`, the task id the run's handle. `tasks/get` answers `working` while the run starts or runs, `completed` with the waiting call's exact result once it finished or failed, `cancelled` once stopped; `tasks/cancel` stops a running run as `StopScript` does and changes nothing on an ended one; `tasks/update` acks; an unknown, another session's or a discarded task is `-32602` `Failed to retrieve task: Task not found`. `server/discover` names the extension only where a task tool is served. Every other call keeps the waiting call: the earlier eras, a request without the extension, an explicit `wait: false`, `RunScripts` / `HandlerScriptRuns`, a script's own `RunScript`, a start that already ended. No TTL: a task lives as its run's record. lib: `ScriptRunOwner.cancel`, `scriptRunTasks` / `taskStatusOf`, `runAnswer`, `BaseMcpServer.scriptRunTasks()` / `servesScriptTasks()`, `TASK_TOOLS`, `SCRIPT_TASK_MARKER`, `TASK_POLL_INTERVAL_MS`; `ToolResultLike` and `CallAnswer` carry an optional `_meta`. See [Script runs](docs/user-guide/SCRIPT_RUNS.md#a-run-as-a-task).
- **MCP protocol 2026-07-28 on stdio, and `--protocol auto|legacy`** (2026-12-15, owner): every stdio binary serves the 2026-07-28 era to a client that asks for it, through a shim in front of the SDK 1.32 server; the era is pinned by the connection's first request. `initialize` pins the earlier eras, served exactly as before. `server/discover`, or a request claiming `2026-07-28` in `_meta["io.modelcontextprotocol/protocolVersion"]`, pins 2026-07-28: `server/discover` is answered from what the instance states (`serverInfo` under `_meta`, its instructions, its capabilities, `supportedVersions: ["2026-07-28"]`); every result carries `resultType: "complete"`, and `tools/list`, `prompts/list`, `resources/list`, `resources/templates/list` and `resources/read` also `ttlMs: 0` and `cacheScope: "private"`; another claimed version is answered `-32022` with the supported list; `subscriptions/listen` is `-32601`; the server sends no notification in that era. `--protocol legacy` (`MCP_PROTOCOL`, YAML `protocol`; default `auto`) installs nothing of it: `server/discover` stays `-32601`. lib's embeddable entry exports the wire constants, `claimedVersion`, `namesTasksExtension` and `ServerDiscovery`, and `BaseMcpServer` gains `discovery()` and `setRequestEra()`. See [CLI options](docs/user-guide/CLI_OPTIONS.md).
- **Long script runs: the run tools say how a long read is waited for** (2026-12-15, owner): the descriptions of `RunScript`, `RunScripts` (compact `HandlerScriptRun`, `HandlerScriptRuns`), the `wait` field and the scripts guide say that a long read is one waiting call, that the client's per-tool time limit bounds it and a call cut by it stops its run, and that larger work is split into runs that each fit; the guide adds how to read a run's stored resources after it ended; [client configuration](docs/user-guide/CLIENT_CONFIGURATION.md#long-script-runs) names each client's limit parameter.
- **A script run's answer names the SAP system** (2026-12-15, owner, pilot 2): `RunScript`, `RunScripts` and `GetScriptRun` (compact `HandlerScriptRun`, `HandlerScriptRuns`, `HandlerScriptGet`) answer `system`, the system's id as SAP's `systeminformation` names it — taken from the lookup the server already makes once per connection for its system parameters, so no request of its own; absent for a sub-run and where no lookup named one (`ScriptRunAnswer.system`, `StartAnswer.system`, `ScriptRunSnapshot.systemId`, all optional). The instructions' opening line says so. No binary named the system before — core and compact neither: no tool reads `systeminformation` for the model, and the id surfaced only inside other answers (a where-used list's description) — so Codex on tiny spent four to six probes per run looking for it. Measured on premise (2026-12-15) on tiny and compact with `--deferred-logon`: the first run's answer names it, `wait: false` too.
- **Big where-used and package-mask searches: what the call costs is said, nothing is limited** (2026-12-15, owner, pilot 2). `SearchSource`'s and compact `search_source`'s `packages` say that a mask walks every package it matches, each with its subpackages unless `include_subpackages` is false, so the search runs longer the more it matches (pilot 2: a two-mask search ran 11.5 minutes). The where-used advice lines (`GetWhereUsed`, compact `HandlerSystem` `where_used`) say that a widely used object has hundreds of users and SAP pages nothing: the terse answer opens with the counts by type, and `enable_only_types` / `disable_types` (SAP's own scope) narrow it before a medium or full read. Measured on premise (2026-12-15) for an interface with 325 using objects (1,281 usage rows): ADT's where-used takes no paging and its scope answer carries no counts; the terse text is 72 KB (1.9 s), medium 279 KB, full 868 KB — and with `--structured-content` each answer also carries the full data as `structuredContent`, 1.19 MB at terse and 1.40 MB at medium or full, which is the 1.3–2.3 MB the pilot's clients received. No summary mode or stored list was added (see the report's concern on structured content).
- **The guides point to the class-enhancement script, say what a tool's answer is, and name a table's columns before a SELECT** (2026-12-15, owner, pilot 2). Where the library serves `workaround/read-class-enhancement.js`: the `class-interface` hint says a class enhancement's code is read by it (core, compact, tiny), `GetEnhancements` carries an advice line saying it lists source code plugins, not a class enhancement, and naming the script — in the hint, on tiny's schema page and on its `FindTool` card. A `FindTool` card now carries the tool's advice line (`advice`), which its `query` also matches. A script's call of `GetEnhancements` is shown with arguments (`object_name`, `object_type`), not `{}`. The scripts guide's `mcp.call` line says which tools answer what, as measured on premise (2026-12-15): a tool with `detail` answers `terse` text by default and JSON text at `medium` or `full`, with `structuredContent.answer.data` where it sends one; any other tool JSON text. The helper-class workaround says to read a table's columns (`GetDdicFields`, compact `HandlerGet` `TABLE` part `fields`) before its class selects from it — pilot 2's agents guessed columns three to four times per run.
- **`workaround/read-class-enhancement.js` reads every include of a class enhancement, and takes a class** (2026-12-15, owner, pilot 2), core and compact: its helper class finds the enhancement's includes in `TRDIR` — `…E`, `…EIMP` and each `…EMnnn` — and reads each with `READ REPORT` (before: `…E` alone, so four of six pilot runs wrote their own temporary class for the rest). With `class` instead of `enhancement`, it finds the class's active class enhancements (`ENHOBJ` with `ENHHEADER`, tool `CLASENH`) by SQL where the SQL read is served (`[GetSqlQuery]`, compact `[HandlerGetData]`; none found, no class is created), else inside the helper class, and reads each whole. The result is now `{ class?, found_by?, enhancements, absent?, note?, includes: [{ enhancement, include, lines } or { …, missing }], class_name?, deleted? }`, each include a stored unit. Measured on premise (2026-12-15): a class enhancement's four includes (E 99 lines, EIMP 54, EM001 and EM002 two each) by name and by its class, core and compact, with and without the SQL read; every helper class deleted.
- **Every script interface names the fields of its answer** (2026-12-15, owner, pilot 2): the one-line interface a script is listed with (`ListResources`, the catalog, `WriteScript`'s description) reads `name(args) → { index_uri: string, overview_uri: string, …, resources, next } — description`, and each entry of the run tools' library section (`RunScript` and `RunScripts`, compact `HandlerScriptRun` and `HandlerScriptRuns`) has a `returns:` line — the top-level members of the header's `@output`, a scalar one with its type, an object or array one by its name; nothing where a script declares no output. Pilot 2's agents chained `corpus` with a guessed `c.index` instead of `index_uri`. The section grows from about 5,300 to about 7,400 characters on each run tool.
- **The run tools list the library scripts** (2026-12-15, owner): the descriptions of `RunScript` and `RunScripts` (compact `HandlerScriptRun`, `HandlerScriptRuns`) end with a library section generated from the typed headers of the scripts the server serves — the set `ListResources` lists, by group; none where the library is off or none of its scripts is shown: each script's URI and `@description`, then its args in full (each type, an object's members and an array's items spelled out, an enum's values, `?` after an optional one, the mode it belongs to as its description opens `With …:`, `give a, or b` for alternatives). A model reads the tool list always and the catalogs only when told; with the scripts listed there, agents called them right first time without reading a catalog (measured on the bench). The server's instructions now say the library's scripts and their interfaces are listed in `RunScript`'s description (`HandlerScriptRun`'s on compact). The section is the headers' own text: the description rules hold the hand-written purpose and notes, and the section, minted only from headers (`librarySection`) and carried only by the run tools, is checked against the headers instead. A `ResourceProvider` names its scripts with the new optional `scriptInterfaces(view)`. About 5,300 characters on each of the two run tools with the shipped library (tools/list on stdio, onprem: core 430,672 → 441,477 characters, tiny 16,177 → 26,982, compact 138,379 → 149,184). `RunScript`'s refusal quoting the input schema and the one-line interfaces of `ListResources` stay. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#the-script-library).
- **WriteScript follows the typed header** (2026-12-15, owner): a script with a typed header is kept with its interface line alone as its description — the header is the one source, and the `description` argument of `WriteScript` and of `WriteResource` kind `script` is ignored for it (the argument's description says so), no longer appended after the line; a script without a header keeps the description it was given. A long argument list in that line (above 120 characters) is written short: `{…}` for an object's members, a `string` argument by its name alone, enums, arrays and other types kept (`corpus.js`: 570 characters to 508, the rest being its `@description`). See [Script runs](docs/user-guide/SCRIPT_RUNS.md#a-scripts-typed-header).
- **Typed scripts: a script's header is its interface, surfaced and checked** (2026-12-15, owner): a script may open with a typed header — a `/** … */` block with `@script <name>`, `@description` (in words, what it returns and whether it stores resources, or that it returns nothing), `@input` (JSON Schema of its `args`) and `@output` (JSON Schema of its answer; absent, it returns nothing), read by plain code (`parseScriptHeader`, exported from `@mcp-abap-adt/lib/embeddable`; the schemas take `type`, `enum`, `properties`, `required`, `additionalProperties`, `items`, `anyOf` and annotations, any other keyword refused). The server surfaces it so the model never needs the code: `ListResources` lists each library catalog and then each script with its interface on one line, `name(args: types/enums) → what it returns`; `WriteScript` (and `WriteResource` with kind `script`) keeps a typed script with that line as its description; the library catalogs are generated from the headers. `RunScript` and `RunScripts` (compact `HandlerScriptRun`, `HandlerScriptRuns`), a script's own `RunScript` included, check `args` against `@input` before anything starts: `script_args_invalid` names each missing or invalid field and quotes the input schema; a header that cannot be read is `script_header_invalid`. A script without a typed header runs unchecked. Every analytics and workaround script, core and compact, carries one in place of `@summary`, `@arg` and `@returns` (`@calls`, `@set`, `@group` stay); the library's unit runs check each shipped script's args against its `@input` and its answer against its `@output`. See [Script runs](docs/user-guide/SCRIPT_RUNS.md#a-scripts-typed-header).
- **The library's analytics and workaround scripts open their answer with `stored_in`** (2026-12-15): "Stored in N resources of this session; read <URI> first." (a workaround's `stored` stays its count of units), beside `resources` and `next`, declared in each script's `@output`. That a script stores its result is each script's own declaration, not a rule of the library: the general sentence that a library script hands its result over through resources was withdrawn from the server instructions, the scripts guide, the scripts/resources hint, `RunScript`/`RunScripts`, `FindGuide`'s library kind and the use-case line (owner); where a place must say something, it says that each script's interface is shown in its resource description and its catalog.
- **`analytics/classes.js`** (2026-12-15, owner's experiment), core and compact: reads a list of classes and stores each one, structured, in session resources — an overview per class (description, package, statement, superclass, friends, interfaces, aliases with what they name, attributes, constants, types, events and methods with their declarations, visibility, level and line, an interface method's declaration from its interface, local and test classes with their components, and which of the other given classes it uses and is used by, comments left out), each line with the URI of its code; a resource for the definition, each method implementation, each local class, local interface and test class (definition and implementation joined across includes), what is left of a local include, each implemented interface, and an index `excerpt` reads. One read each of metadata, the outline's parts view and the five includes per class, one outline and one source per interface (core `GetClass`, `GetLocal*`, `GetInterface`, `GetObjectOutline`; compact `HandlerGet`, `HandlerGetPartial`); declarations are cut by plain code from the statement SAP's outline places each element on. It answers only `resources` (each class's overview first) and `next`, with `unread` for a class SAP does not have; an include SAP answers 404 for is no gap.
- **`GetDdicFields`: the full field list of a table, structure or database view in one call** (2026-12-14), core read-only tool, compact `HandlerGet` `part: 'fields'` on `TABLE` and `STRUCTURE`, on premise and on ABAP Cloud. One `GET /sap/bc/adt/ddic/elementinfo?path=<name>` (adt-clients' `getStructureElementInfo`, read by adt-strategies' `readStructureElementInfo`) answers every field in order, the fields of each include and append structure resolved at any depth — which the DDL source of `GetTable` / `GetStructure` does not show (an include is one line there, an append not at all). The answer is compact JSON: one row per field (`name`, `key`, `data_element`, `type`, `length`, `decimals`, the `include` it sits in and its `level`, the short `text`; a fact SAP does not state is left out), and one row per include or append (`kind`, `name`, the include it sits in). Measured on premise: the field list equals the table's active DD03L rows one for one, appends included. SAP states no offsets, fixed values, foreign keys or labels besides the short text; a name that is no object, or an object that is no table, structure or database view, is refused in words.
- **The version tools read four more kinds** (2026-12-14): `GetObjectVersions`, `GetObjectVersionSource` and `GetObjectVersionDiff` take `object_type` `transformation`, `access_control`, `service_definition` and `enhancement`, on premise and on ABAP Cloud (both type tables list their versions), each through its adt-clients object; feed and content measured on premise. An `enhancement` is read as a source code plugin (`ENHO/XHH`); for any other subtype the listing fails, and only then the repository search names it: a class enhancement (`ENHO/XH`) is read through the two program includes that hold its code (its name padded with `=` to 30 characters, then `E` and `EIMP`; see the next entry). Data elements, domains and packages (SAP lists their versions and refuses the content, `403`), the enhancement spot (`500`), views, message classes and text elements (no feed) stay refused by the schema. The new workaround guide `workaround/version-history` reads those through `SVRS_GET_VERSION_DIRECTORY_46`, `SVRS_GET_REPS_FROM_OBJECT` and `SVRS_GET_VERSION_REPS_40` from a helper class, and the `search` tool hint points to it. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md).
- **The version tools read the include, the function group and the service binding, and a class enhancement through its includes** (2026-12-14), on premise: `GetObjectVersions`, `GetObjectVersionSource` and `GetObjectVersionDiff` take `object_type` `include`, `function_group` (the function pool's main source) and `service_binding` (a version's content is the binding's JSON text, as SAP sent it), each through its adt-clients object (adt-clients 49.2.0, interfaces-adt 34.6.0, adt-strategies 0.30.4; the on-premise type table alone lists their versions, so ABAP Cloud's schema does not offer them). `object_type` `enhancement` of a class enhancement (`ENHO/XH`) now answers, after the failed source code plugin read and the one search that names the subtype, the version lists of its two includes in order — `…E` the declarations and hooks, `…EIMP` the method bodies —, each labelled with its `part` (terse: the two listings, each under `# object include <NAME>` and `# part …`; JSON levels: an array of the two answers; raw: the two feeds, a blank line between); a version of each is read with `object_type` `include`. SAP keeps only the active form of those includes: an older version of a class enhancement, and an enhancement of another subtype, stay with the `workaround/version-history` guide and `workaround/read-version-history.js`. On ABAP Cloud a class enhancement is still answered with an error naming its two includes. Measured on premise: an include with 27 versions, a function group with 24, a service binding with 7, a class enhancement's two includes.
- **The version tools list a domain's and a data element's versions** (2026-12-14), on premise: `GetObjectVersions` takes `object_type` `domain` and `data_element` (adt-clients 49.3.0's `getVersions` on `AdtDomain` and `AdtDataElement`, interfaces-adt's `versionList`: the list alone, on the on-premise table only, so ABAP Cloud's schema does not offer them). SAP refuses a version's content (`403` `ExceptionActionNotSupported`, measured on premise), so `GetObjectVersionSource` and `GetObjectVersionDiff` take the two kinds only to answer that, sending nothing, and name the `workaround/version-history` guide. That guide and `workaround/read-version-history.js` now say they serve a data element's or a domain's history where the version tools list none. Measured on premise: a data element and a domain, each listed, its newest version's source refused.
- **The `workaround` library group** (2026-12-14, owner): `mcp-abap://library/workaround` holds the scripts of the workaround guides — each does what no tool does through a temporary class in `$TMP`, run and deleted at the end — beside `analytics`, `development` and `support`: `read-class-enhancement.js`, `read-version-history.js`, `read-documentation.js`, `read-job-logs.js`, `read-application-logs.js`, `read-field-catalog.js`, `read-transport-keys.js` and `read-sapscript-texts.js`. The `development` group holds no script for now. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#workaround).
- **`workaround/read-class-enhancement.js`** (2026-12-14), core and compact: reads the code of a class enhancement, which no tool reads, through a temporary helper class — created in `$TMP` (or the package given), its `main` doing `READ REPORT` of the enhancement's include, activated, run, its lines taken from the console output, and deleted at the end, also when a step failed. The worked example the helper-class workaround guide now names. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md).
- **`workaround/read-version-history.js`** (2026-12-14), core and compact: the executable form of the version-history workaround, which `mcp-abap://guide/workaround/version-history` now names where the library serves it. It takes an object name and its version object type (VRSD `OBJTYPE`: `DTED`, `DOMD`, `DEVC`, `VIED`, `TABD`, `MSAD`, `MESS`, `ENHO`, `REPS`; `DTEL`, `DOMA`, `VIEW`, `TABL` and `MSAG` are taken for theirs, measured on premise) and lists the versions with `SVRS_GET_VERSION_DIRECTORY_46` (number, request, author, date, time); with `version` (a number, `0` or `'active'`) it also reads that version's code: a `REPS` include with `SVRS_GET_REPS_FROM_OBJECT`; an enhancement implementation (`ENHO`), any version, as SAP's own version compare reads it (`CL_ENH_FACTORY=>GET_ENHANCEMENT` with the `versno`, then `GET_DATA`) — a class enhancement's `E` include built from that version's data by `CL_ENH_TOOL_CLASS=>GET_ENHINCINX_AND_EINCLUDE` (writes nothing), its `EIMP` include and a summary of what it adds, a hook implementation's sources by spot and position, a BAdI implementation's BAdIs, classes, flags and filter values, an interface enhancement's methods (with parameters), attributes and events, a function group enhancement's parameters per function module, a Web Dynpro enhancement's controllers, new code and views (read field by field through RTTI), any other tool (a Web Dynpro configuration enhancement) named with a plain statement that its content is not read yet; a data element (`DTED`) or a domain (`DOMD`), any version, with `SVRS_GET_VERSION_DTED_40` / `SVRS_GET_VERSION_DOMD_40` (read only; version `0` the active one, read from the dictionary), answered as `definition`, lines of text — a data element's domain, type, length, decimals, set flags, last change and texts per language (description, short, medium, long and heading labels with their lengths), a domain's type, length, decimals, conversion exit, value table, last change, descriptions and fixed values with their texts per language — or `missing` with the reason (no such version, no active form, a version SAP stored empty). No tool runs a function module, so it calls them inside a temporary helper class in `$TMP` (or the package given), run and deleted at the end, also when a step failed. An object with no version — one deleted with its history — is an empty list and a note, not an error. Measured on premise (a class enhancement's versions 0 and 1, a hook implementation whose version 1 lacks a line of version 0, a BAdI implementation's versions 0–2, an interface, a function group and a Web Dynpro enhancement; a deleted data element whose version 1 has a 10-character domain and version 6 a 20-digit one, its active form missing and its newest version stored empty; a domain's active version and version 1, alike but for their last change). See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#read-version-history).
- **Six more workaround scripts** (2026-12-14, owner), core and compact, each for what ADT serves no tool for. The data tools may be off, so a script that needs table rows reads them with the SQL read where it is served (`@calls [GetSqlQuery]`, compact `[HandlerGetData]`; a cut answer is read again for every row SAP counts) and otherwise selects them inside its helper class; a function module runs only inside the helper class, created in `$TMP` (or the package given), run once for the whole list and deleted at the end, also when a step failed. Measured on premise, both sets, both routes.
  - `read-documentation.js`: object documentation and message long texts (SE61), each document's newest active version line by line in ITF — `DOKHL` and `DOKTL` by SQL (no class), else `DOCU_GET` (`version_active_or_last` other than `L`) in the helper class.
  - `read-job-logs.js`: background jobs from `TBTCO` (by name or `*` pattern, start date, user, status, or as named) and each job's log lines with `BP_JOBLOG_READ`.
  - `read-application-logs.js`: application log headers from `BALHDR` (by log number, or object, subobject, external number, date, user) and all their messages with one call of `BAPI_APPLICATIONLOG_GETDETAIL`.
  - `read-field-catalog.js`: what `GetDdicFields` (compact `HandlerGet` part `fields`) does not state — offsets, domains, check tables, internal types and lengths, conversion exits, labels, fixed values — from `DDIF_FIELDINFO_GET` with `DO_NOT_WRITE = 'X'`, added to the field list, which is read side by side with the helper class.
  - `read-transport-keys.js`: the table keys (`E071K`) of a request and its tasks — by SQL (no class), else the same SELECTs in the helper class (`TR_OBJECTS_OF_REQ_AN_TASKS_RFC` left out: measured, it returned a request's own keys without those of its task and refused a task).
  - `read-sapscript-texts.js`: SAPscript texts with `READ_TEXT`, header and lines; a `*` pattern or a missing language is looked up in `STXH` first.
  - Each takes the class run's console output as the class wrote it, `&` included (see Fixed: the server decodes it).
  - The guides: `workaround/logs` names `read-application-logs` and `read-job-logs`; new workarounds `texts` (documentation, message long texts, SAPscript texts), `field-catalog` and `transport-keys` name theirs — each only where the library serves it. A page names its script and what the script reads and leaves the route to the script: no workaround page names the SQL read or a table read, which a server without the data tools does not serve. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#workaround).
- **`analytics/development.js`** (2026-12-14), core and compact: computes a development — packages, namespace, requests — and writes it as a resource with its members by kind (`own`, `enhancement`, `modification`). A modification mark counts only when its request is in the system (else a trace of a patch, dropped) and is the development's or a task of one (else listed at the boundary as `foreign-modification`); the requests are checked in one SQL read of E070 where the SQL read is served (`@calls [GetSqlQuery]` / `[HandlerGetData]`), else one read per request. An enhancement carries its tool and the objects it names (ENHHEADER, ENHOBJ); a class enhancement is a gap `enhancement_unread`. `corpus` and `impact` take its URI as `development` (the corpus alone reads the development's own code, modifications and enhancements), or compute it inline from `root` and `packages`, `transports`, `namespace` — the `development` object argument is gone. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md). Fix round (2026-12-14): `corpus` of a development URI alone reads its source code plugins by name (`GetEnhancementImpl`, core), as the walk from a root does; a BAdI implementation (through the SQL read) has its implementing classes read and is linked to its spot and classes rather than listed unread; a patch request's standard objects with no counted modification are neither members nor gaps but one `dropped_requests` entry per request (one note request gave 1,146 gaps live); `dependency-graph` and `call-graph` take a development URI and mark their nodes by it.
- **`mcp.parallelCalls` in a script** (2026-12-14): the run's bound of calls in flight, a read-only number (`--script-parallel-calls`, `MCP_SCRIPT_PARALLEL_CALLS`, YAML `script-runs.parallel-calls`, default 16), so a script spreads its calls over session keys `0 … mcp.parallelCalls - 1` without taking the bound as an argument. See [Script runs](docs/user-guide/SCRIPT_RUNS.md#the-script).
- **FindGuide, ReadGuide and FindTool** (2026-12-13, owner): the guidance made visible in `tools/list` where guide providers are registered — on every binary of ours, on tiny in the model's ceiling. Each schema is built from the served pages once every other tool is registered: FindGuide's kinds and use cases, ReadGuide's enum of the served guide pages and catalogs, FindTool's action, object and use-case facets (only the values this server serves). FindGuide and ReadGuide answer what `ListResources` and `ReadResource` answer on the same pages. lib: `ResourceProvider.guidePages` / `toolCards`, `GuidePage`, `ToolCard`, `GUIDE_KINDS`, `GUIDE_TOOL_NAMES`; `ViewTool.outputSchema`; `ResourceProvider.entryUri` and `serverDescriptionFor` (`serverInfo.description` names where guidance starts). On tiny, each tool only scripts call has a schema page, `mcp-abap://guide/tool/<name>`, generated from its registered schemas. Under the general tool rules (2026-12-14): the three descriptions are one sentence of the function under 160 characters, naming no field of the answer (their output schemas do): "Finds the guidance for a multi-step task — use cases, tool hints, workarounds and ready library scripts this server offers — from words of the task."; "Reads one guide page this server offers: a use case, a tool hint, a workaround, a library catalog or a script-only tool's schema."; "Finds the tools this server serves by action, object, use case or a few words, with each tool's purpose and tool hint, and a script-only tool's call." The steering to read a use case first stays in the server instructions and the index; the three carry search texts (`tools/tool-search.json`, `_meta["mcp-abap-adt/search"]`). See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#the-guide-tools-findguide-readguide-findtool).
- **Our binaries serve the guides and the script library** (2026-12-13). Every binary (stdio, Streamable HTTP, SSE; core, compact, tiny and their `-ro` ones) registers `guidesProvider()` and `scriptLibraryProvider()`: `ListResources` lists `mcp-abap://guide/index` and `mcp-abap://library/analytics`, and initialize carries their instruction lines. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#on-our-binaries).
  - **The switch:** `--script-library` / `MCP_SCRIPT_LIBRARY` / YAML `script-library.enabled`, `on` by default; `off` or `false` hides the library — nothing of it is listed, read or run, and a library URI answers `resource_not_available` to `ReadResource`, to the run tool and to a script's sub-run. Any other value stops the start: `Invalid --script-library: must be on, off, true or false`. No lib option: an embedder registers the provider or does not.
  - **Packaging:** `@mcp-abap-adt/server-runtime` depends on `@mcp-abap-adt/guides` and `@mcp-abap-adt/script-library` (`^26.5.14`, lockstep). Both need lib's provider API, which lib 26.5.14 lacks: at the 26.6.0 release every floor goes to `^26.6.0` and lib is published first.
- **The analytics scripts of the library** (2026-12-13): `mcp-abap://library/analytics/corpus.js`, `dependency-graph.js` and `call-graph.js`, each in a core and a compact version, with the group's use text (`script-library/scripts/analytics/USE.md`). Each spreads its calls over session keys `0 … mcp.parallelCalls - 1` (no `parallel` argument since 2026-12-14) and answers URIs and counts, never code.
  - `corpus` reads a package (`package`, `subpackages`) or a list of objects (`objects`: classes, interfaces, programs, function groups) through the outline and one read of the parts per object (core `GetPackageContents`, `GetObjectOutline`, `GetSourcePart`; compact `HandlerGet` `contents`, `HandlerGetPartial`), and writes one resource per unit with its full code (`<TYPE> <OBJECT> / <level> <PART>: full code`, level `method` — a local class's methods too —, `event`, `form`, `function`; `incomplete code` for an event block read across an `INCLUDE` SAP did not answer, the gap and SAP's error in the index, each piece's include and lines kept), one outline per object, `<corpus> / dynamic call candidates` (`CALL FUNCTION <var>`, `CALL METHOD (…)`, `PERFORM (…) IN PROGRAM`, `SUBMIT (…)`, `CREATE OBJECT … TYPE (…)`, found by the one regular expression the owner allowed, inside the scripts) and `<corpus> / corpus index`, which lists every resource written.
  - The development (2026-12-14): `corpus` from a root walks its development to the closure and one step outside it — the development being the root's package hierarchy (its main package with all subpackages) ∪ (the objects of its transport requests ∩ its namespace), each part overridable as `packages`, `transports` and `namespace`, or the whole given as a development URI (`development.js`); an object outside is read as its outline alone, a boundary node, and not followed. The index marks `in_development` and `boundary` and keeps the development. What the development changes in standard SAP is read too: each block the Modification Assistant marked for one of its requests is a `modification` unit, and on core its enhancement implementations are `enhancement` units, linked to the object they hook; the index marks them with `kind` and `changes`. `impact` follows users inside the development and shows a user outside it with its call site, its own users not searched. This replaces the unbounded closure, which did not finish on a standard report.
  - `corpus` scope `transport` (2026-12-14): a transport request's objects, one development, are the corpus (a class part reads its class, a function module its group). Every index entry carries its hop from the root (0 outside `root`) and its package. A function group's `L<group>TOP`, a program's `…TOP` include, is read as the object's `declarations` unit; every program's logical database is read from its metadata, and the call graph has the edge from a report's `GET <node>` event to the logical database's `PUT_<node>` form.
  - `excerpt.js` (2026-12-14): lines of a corpus by unit, include or text, each with its include and line, from the corpus's resources alone; writes `<corpus> / excerpts`.
  - `impact.js` (2026-12-14): the reverse dependency graph of a corpus's objects or of targets — where-used once per hop for all its targets (a function module as `GROUP|FM`), each use's lines from where-used inside the user, the users followed to the full closure unless `depth`; writes `<targets> / reverse dependency graph` with edges `{ target, user, package, include, line, statement }`.
  - `corpus` from a root (2026-12-13): `root` (`{ type, name }`, a function module as `FUNC`) instead of `package` / `objects`. It reads the root, then every object its code names statically — a function module's group, the programs of `PERFORM … IN PROGRAM` and `SUBMIT`, the classes and interfaces it calls or uses, a report's logical database (from its metadata: `GetProgram` / compact `HandlerGet` `metadata`) — until it finds no new object, the full closure; `depth` (optional) stops it after that many hops. Each object is read once; the names of one hop are resolved together (core: one `DescribeByList`; compact: `HandlerSystem` `search_object` per name, in parallel); an object that cannot be read is a gap and the walk goes on; a dynamic call stays a candidate. Each object is read with its hop and the reference that reached it; the answer adds `by_depth`.
  - The corpus writes one resource per object, `<TYPE> <OBJECT> / object <OBJECT>: outline and units` (its outline, declarations and units, each unit with its URI and description), and the index lists the objects' resources: a corpus of thousands of units kept the index within the bound of one resource (measured: a flat index of a standard report's walk exceeded 4 MiB). The graphs read the units through the objects' resources.
  - `dependency-graph` and `call-graph` take the index's URI and write `<corpus> / dependency graph` (object to object, a name reaching only an object of a type its statement allows) and `<corpus> / call graph` (unit to unit, a call through an instance reference listed as unresolved). They read each member of a chain (its call at the member's own line) and each expression inside a string template. The dynamic part of a call (a name held in a variable) is never an edge; the statement's static calls are. A local class's name hides only class and interface references.
  - A script header's `@calls [tool]` (2026-12-14) marks a tool the script calls only where served — the catalog keeps the script where it is not, and names it where it is.
  - A script header's `@arg [name]` marks an optional arg: the catalog says so and its example run leaves it out, so the `corpus` example names one scope. The example fills in no value (2026-12-14): a script reads its bound from `mcp.parallelCalls`.
  - The library scripts are QuickJS bodies, not the server's code: Biome leaves `script-library/scripts/` out, and the prose-matching source check does not scan it (the owner, 2026-12-13); a source check of its own (`libraryScriptRegex.test.ts`, in `npm run check:sources`) holds a regular expression there to the corpus scripts' dynamic-call detection (`DYNAMIC`, `dynamicKind`), read from the syntax tree; `analytics.test.ts` runs each script in QuickJS against a fixture corpus.
  - See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#analytics).
- **Script library: `@mcp-abap-adt/script-library`** (2026-12-13). A new package, one resource provider (`scriptLibraryProvider()`) serving ready scripts under `mcp-abap://library/<group>/<name>.js` (kind `script`, in the server's set: core and tiny take a script's core version, compact its compact one, under the one URI) and one catalog per group under `mcp-abap://library/<group>` (kind `catalog`; `ListResources` lists the catalogs only). A script's header (`@summary`, `@arg`, `@returns`, `@calls`, `@set`, `@group`; `parseHeader`) says what it calls: it is visible only where every tool it calls is a script's tool on that server and where it can be run by its URI, and a hidden script is named nowhere in its catalog and answers `resource_not_available` to a read or a run of its URI, from the model and from a script (a script's run beyond the nesting depth is refused `script_nesting_depth` before the URI is read). A catalog holds the group's `USE.md` text (an intro, a section per script, composition sections shown only when every script they name is visible) and, per script, its URI, summary, args, result, calls and the shallowest run the server allows — the model's own `RunScript` / `HandlerScriptRun`, else one `mcp.call` from a script, each required arg named. The scripts live in `script-library/scripts/`; `npm run library:generate` writes them into the committed `src/shipped.ts`, which a test holds to the sources. Its groups are the use cases': `analytics`, and `development` and `support`, which hold only their intro (a group with no script is not listed). See [its README](script-library/README.md) and [Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md#script-library).
- **Guides: `@mcp-abap-adt/guides`** (2026-12-13). A new package, one resource provider (`guidesProvider({ library })`) serving read-only guides under `mcp-abap://guide/`, grouped in layers, no layer repeating another. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#the-guides) and [Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md#guides).
  - **`index`** lists each layer's served guides under its heading, the use cases under their group, and the library's catalogs; it points to a guide only where that guide is served. **`scripts`** is the script hint, rendered per server: the run tools, `WriteScript`, the session keys, sub-runs and the debugger from a script only where they are served, the library only where one is served beside the guides. **`tool-search`** holds each allowed tool's keywords and semantic text.
  - **Tool hints**, `tools/<group>`, one per object class, the same groups on core, tiny and compact (`class-interface`, `program-include`, `function`, `cds`, `ddic`, `rap`, `package`, `transport`, `search`, `debugger`, `runtime-trace`, `scripts-resources`): a short handwritten text, then the tools this server allows. A tool only a script reaches is shown with its `mcp.call`. On compact a group lists the `Handler*` tools with that group's `object_type` values (`HandlerSystem` with the group's actions), their other dispatch fields whole, the values read from the registered schema (`enum`, or `const` where one is left), and an example from a verified table for a route that schema still offers. The data hints (`ddic`, `cds`) name the table read and the ABAP SQL read, customizing kept in plain tables included, each only where it is served.
  - **Use cases**, `usecase/<group>/<name>`, grouped like the library: `analytics` (`explain-report`, `change-impact`, `where-used`), `development` (`change-activate`, `create-rap`, `run-class-or-fm`), `support` (`debug`, `dump-analysis`, `trace-profile`). Each says which library script to start with, how to compose scripts, what to read next with which tools and how to shape the answer, linking the hints and workarounds it builds on.
  - **Workarounds**, `workaround/<name>`, for what ADT offers no tool for: a helper class that calls standard function modules — `helper-class`, `run-sequence`, `customizing` (values standard logic computes), `logs` (SLG1 messages, SM37 job logs). Served only where a class can be created and run, so never on `-ro`. A table read is a tool, never a workaround.
  - **Links only to what is served:** a page names a tool, a value, a hint, a workaround or a library script only where this server serves it; a step that needs one that is not is left out whole; a page whose purpose is not served is neither listed nor read. `guidesProvider({ library })` takes the script library registered beside it; our binaries pass theirs.
  - The guides follow the access configuration: a denied tool is neither listed nor described, and a guide with nothing left is neither listed nor read. Its instruction lines name the index with its layers and the `scripts` guide.
- **Server instructions and native MCP resources** (2026-12-13). Every server answers initialize with `instructions`: a fixed line on where resources are listed, searched and read and that the run tool (`RunScript`; `HandlerScriptRun` on compact) runs a script by `script_uri`, then each resource provider's lines. Where it serves resources, a server also answers the protocol's `resources/list` and `resources/read` as `ListResources` and `ReadResource` answer — each only where its tool is one of the model's tools, else "method not found". On the stdio binaries inside the session; over Streamable HTTP and SSE the providers' entries alone, since a native request cannot carry a `state_handle`. `EmbeddableMcpServer` serves no native resources. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md) and the [embedder's guide](src/embeddable/docs/ARCHITECTURE.md).
  - lib: `instructionsFor(setKind, providers)`, `registerNativeResources(server, port, view, transport)`, `RESOURCE_NOT_FOUND`, `NativeResourcesTransport` and the port `resourceTools` with its types are exported from `@mcp-abap-adt/lib/embeddable`. `BaseMcpServer` takes `toolSetKind` (its one family, which its instructions and its provider view name; `toolSetKindOf(registry)` from `@mcp-abap-adt/lib/handlers` reads a registry's) and `nativeResources` (absent: the providers' entries alone; `stdio` opts in to the session's resources; `false` none); a resource tool a custom registry registered itself gets no native method. `HandlerExporter` gains `instructions()` and `registerNativeResources(server, transport)`.
  - server-runtime: the stdio, Streamable HTTP and SSE server classes take `resourceProviders` and pass their registry's family to the instructions.
- **Resource providers and `ListResources`' `query`** (2026-12-13). lib's `BaseMcpServer` and `HandlerExporter` take `resourceProviders`: read-only resources served beside the store under a URI prefix of their own. See [Script runs](docs/user-guide/SCRIPT_RUNS.md#resources-for-scripts) and the [embedder's guide](src/embeddable/docs/ARCHITECTURE.md).
  - `ListResources` lists the store's resources, then the providers' entries (`scope` `provider`); `ReadResource` reads them; `DiscardResource` of one is `resource_not_available`, from the model and from a script; `WriteResource` cannot make one. A provider entry may be of the new read-only kind `catalog` (`PROVIDER_KINDS`; `RESOURCE_KINDS` stays the writable set). A provider `script` entry runs by its URI as `script_uri`, nested from a script too, where `ReadResource` is served as for a stored script.
  - Without a store, a server or an exporter given providers serves `ListResources` and `ReadResource` for them alone; without either, no resource tool, as before.
  - `ListResources` takes an optional `query`: words split on white space, each of which must occur, case-insensitively, in a resource's URI or description; empty or blank lists everything. Plain text, no pattern.
  - A provider is asked with a `ProviderView`: the set's kind, the model's and a script's effective tools (`ViewTool`: name, listed description, JSON input schema, search texts), `may` (the access decision restricted to them, per value on compact), the ceiling (tiny), the session-key bound and the nesting depth. New exports of `@mcp-abap-adt/lib/embeddable` (and the root entry): `ResourceProvider`, `ProviderEntry`, `ProviderKind`, `PROVIDER_KINDS`, `ProviderView`, `ProviderViewInput`, `ProviderSetKind`, `ViewTool`, `providerViewOf`, `uriRunnable`, `matchesQuery`. `CompositeHandlersRegistry` carries the access decision's predicate (`accessMay()`, `hasModelCeiling()`), set by `registryOf` and `HandlerExporter.createRegistry()`.
  - **Migrating:** nothing changes without `resourceProviders`, but `ListResources`' optional argument. The resource port (`HandlerContext.resources`) answers `ReadResourceRecord` / `ListedResource`, whose `kind` is a `ProviderKind`; `ResourceToolsOptions` is a union (a store with its `keys`, or `mode: 'providers-only'`).
- **`RunScripts` (compact `HandlerScriptRuns`): several scripts in parallel inside one call** (2026-12-12). `runs` is a list of `RunScript`-style items (`script` or `script_uri`, `args`); the call answers once every script has ended, `{ runs: [...] }` in input order, no handles. The scripts take no place of the session's run limit, are not recorded in the host's store, and `GetScriptRun` / `StopScript` do not see them.
  - An unreadable `script_uri` refuses the call whole, naming the item's index, counted from 0 (`runs[0]` is the first item). The call runs up to its bound at once and starts the rest in input order as scripts end.
  - The bound: `--script-runs-parallel` / `MCP_SCRIPT_RUNS_PARALLEL` / YAML `script-runs.parallel` / lib `scriptRunsParallel` on `ScriptRunOwner`; default 16, apart from `parallelCalls`.
  - Cancelling stops every script of the call on stdio and SSE; on the exporter path `registerOnServer` joins the SDK's signal on any transport for the script-run and resource tools it registers (not for the library tools). On Streamable HTTP the cancellation and `SessionClose` queue behind the call, so only the host's shutdown stops a never-ending call there. A long session is required on Streamable HTTP.
  - Access: it takes `RunScript`'s verdict unless an entry names the plural and not its base (`deny: RunScript` + `allow: RunScripts`).
  - New exports of `@mcp-abap-adt/lib/embeddable` (and the root entry): `callScriptRuns`, `DEFAULT_SCRIPT_RUNS_PARALLEL`, and the types `CallScope`, `CallRefusal`, `CallStopListener`, `ScriptRunStoppedBy`, `SessionScriptRuns`, `ScriptRunTools`, `ScriptRunBatchTools`. `ScriptRunOwner.openCall(key, instance)` answers a `CallScope` or `{ refused: 'shutdown' }`; `CallScope.onStop(listener)` answers the listener's take-off.
- **A script runs scripts, and debugs** (2026-12-13). A script's `RunScript` (compact `HandlerScriptRun`) in wait mode starts a sub-run; the debugger's tools are callable from a script. See [Script runs](docs/user-guide/SCRIPT_RUNS.md#a-script-runs-scripts).
  - **Nesting depth:** `--script-nesting-depth` / `MCP_SCRIPT_NESTING_DEPTH` / YAML `script-runs.nesting-depth` / lib `scriptNestingDepth` on `ScriptRunOwner` (and `scriptRunOwner` of `@mcp-abap-adt/script-runs`). A whole number of at least 0, default 1 (a script may run scripts, those may not), 0 none; a call beyond it is refused `script_nesting_depth`, naming the depth in effect. New export `DEFAULT_SCRIPT_NESTING_DEPTH`.
  - **Sub-runs:** `wait: false` is refused in a script; `RunScripts` / `HandlerScriptRuns`, `GetScriptRun` and `StopScript` stay out of scripts (a script runs sub-scripts side by side with `RunScript` on several session keys). A sub-run sees its parent's script view, takes no place of the session's limit and has no handle. A nested `RunScript` holds its session key's turn while it runs. Cancel, the session's end and the shutdown stop the whole tree, deepest first; a client's cancel of a wait-mode `RunScript` stops it on stdio and SSE.
  - **The debugger in a script:** every debugger tool and parameter the model has (other user, take-over, AMDP), under allow and deny; the debug batch tools stay out, and `HandlerExporter`'s scripts get no debugger. A run's debug session belongs to the run. At the run's end its cleanup is the model's `DebugStop`, plus the release of a catch no call attached and the deletion of AMDP debuggees left at a break; a script's compact AMDP `end` deletes the debuggees it knows at a break before logging off. The cleanup waits for no AMDP debuggee's end (2026-12-13): at a break of the run's `AmdpDebugStart` session it deletes the debuggee, sends the stop and logs off, and the logoff ends the AMDP session; `AmdpDebugStop` itself waits as before. Once SAP answered the stop the cleanup waits for no AMDP event read still open either (core and compact): the connections are closed and the run logs off. Nothing extra on the host's shutdown. SAP's cleanup notes are `cleanup_notes` beside `cleanup_failures` in the run's answer.
  - **One debugging slot per SAP user:** breakpoints and the `stopListener` belong to the SAP user, so a script, the model and an IDE of one user may end each other's listener and delete each other's breakpoints; another SAP user isolates them. Known limits: in a script's compact AMDP session, a break reported late after a failed restart or racing a delete may stay until SAP ends it; a script's `DebugStop` interrupted while it opens the connection to attach a caught debuggee can lose that catch — the debuggee stays suspended until SAP releases it, with nothing in `cleanup_failures`; a break of another AMDP debuggee reported while the run's cleanup is under way is not deleted (the run's logoff ends the AMDP session); after a script cleared all its breakpoints and ended a compact session again, a refused `stopListener` at the run's end may name a breakpoint already deleted in `cleanup_failures`.
  - **lib:** `BaseMcpServer.debuggerOptions()` states the breakpoint-conflict policy of the instance's debugger and of each run's.
- **`readOnlyHint` is configurable** (2026-12-12): `--read-only-hint-actions` / `MCP_READ_ONLY_HINT_ACTIONS` / YAML `annotations.read-only-hint` / lib `toolAnnotations: { readOnlyHint }` on `HandlerExporter`. Tool-name patterns; `none` (YAML `[]`) switches it off; a value pattern is refused at startup. Default: the four run tools of the `-ro` sets. A server given a `handlersRegistry` that registers its own tools adds the hint to each tool its list names (it never removes one the registry gave). Read-only means the ABAP system only. A writing tool in the list drops approval prompts in some clients and lets some clients retry it after a disconnect; see [Script runs](docs/user-guide/SCRIPT_RUNS.md#parallel-calls-by-client) for how clients run calls in parallel.
- **Script-only actions** (`--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS`, `restrictions.script-only-actions`, lib `scriptOnlyActions`). A matched tool is hidden from the model and callable from scripts. Script-only wins over deny. An exact allow opens the tool for both.
  - The script-run tools are never hidden by it, and naming one exactly stops the start.
  - Beside a script-only list, a script-run tool is closed only by an exact deny entry or a stated `default-action: deny`, and then only an exact allow opens it. A deny pattern or an allowlist's implicit default does not close it.
  - A script-only entry on a tool no script may call closes it for everyone and is counted on the start line.
  - lib also takes a `modelCeiling`, which fixes the model's tools whatever the lists say. No flag, variable or key reads it: an embedder passes it, and the four tiny binaries carry one in their tool set. `SCRIPT_MODEL_CEILING` is the ceiling the two stdio tiny packages pass, `SCRIPT_MODEL_CEILING_HTTP` the one the two Streamable HTTP packages (`tiny-http`, `tiny-http-ro`) pass.
  - `HandlerExporter` takes `scriptOnlyActions` and `modelCeiling`: it hands out the model view and runs scripts on the script view.
  - `toolAccess` answers both questions, what the model sees and what a script may call, for embedders. Its views, the ceiling and `may` reach the tools of `BaseHandlerGroup`s; an embedder's own `IHandlerGroup` that is not one passes through untouched, and restricting it is the embedder's.
  - A registry built under the policy (`registryOf`, `HandlerExporter.createRegistry()`) keeps it: a group added with `addHandlerGroup` goes through the model's and the script's view, ceiling included, as the groups it was built with did. Nothing configured, an added group is taken as it is.
- **The tiny packages** (2026-12-12): `@mcp-abap-adt/tiny` (`mcp-abap-adt-tiny`, stdio), `@mcp-abap-adt/tiny-ro` (`mcp-abap-adt-tiny-ro`, stdio), `@mcp-abap-adt/tiny-http` (`mcp-abap-adt-tiny-http`, Streamable HTTP) and `@mcp-abap-adt/tiny-http-ro` (`mcp-abap-adt-tiny-http-ro`, Streamable HTTP); no SSE binary. The core or core-ro tool set, but **the model sees a fixed list**: `DiscardResource`, `GetScriptRun`, `ListResources`, `ReadResource`, `RunScript`, `RunScripts`, `StopScript`, `WriteResource`, `WriteScript` (Streamable HTTP adds `SessionOpen`, `SessionClose`). Scripts reach the set under `--allow-actions` / `--deny-actions` / `--default-action`; no list adds a tool to the model's list or removes one. `--script-only-actions`, `MCP_SCRIPT_ONLY_ACTIONS` and `restrictions.script-only-actions` (an empty YAML list too) stop the start with exit 1. The tiny binaries list no MCP prompts: every recommendation lives in the guides. Scripts of `-tiny-ro` and `-tiny-http-ro` cannot write to SAP. Registry entries `server-tiny.json`, `server-tiny-ro.json`, `server-tiny-http.json`, `server-tiny-http-ro.json`.
  - lib: `tinyToolSet`, `tinyReadOnlyToolSet`, `tinyHttpToolSet`, `tinyHttpReadOnlyToolSet` (`@mcp-abap-adt/lib/tool-set`), `ToolSet.modelCeiling`, `SCRIPT_MODEL_CEILING_HTTP` (the ceiling plus `SessionOpen`, `SessionClose`).
  - Docker: the four are `VARIANT`s of `docker/Dockerfile` (with services in `docker-compose.yml`), built and checked by `scripts/ci/check-images.mjs`.
- **`LOCK_ACTIONS` is exported from `@mcp-abap-adt/lib/compact-shared`:** `['lock', 'unlock']`, the actions of `HandlerLock`, which compact-modify now lists as members beside its object types (see the #483 entry under Fixed).
- **Migrating:** nothing changes without a script-only list or a ceiling.
  - An embedder or a hub adds `scriptOnlyActions` beside `deniedActions`, parsed with `parseScriptOnlyEntry`.
  - A `CompositeHandlersRegistry` built by hand, without the new parameter, serves no script-only tools.
  - `accessStartLine` takes the unmatched entries of both lists, `{ denied, scriptOnly }`, and the script-only counts. Its earlier call, with the deny list's unmatched entries as an array, still compiles and gives the same line.

### Changed

- **Unit lists before unit reads in authorization analysis; includes read as includes; a reason before each source read on Codex** (2026-12-17, from the profiles v2 bench). The `analytics/authorization-analysis` guide's first step lists a program's forms, events and includes and a class's methods before reading the checks by name, and the profile serves the lists: `ListProgramForms`, `ListProgramEvents`, `ListClassMethods` and `GetIncludesList` on core, `HandlerGetPartial` `list` `FORMS`, `EVENTS` and `METHODS` on compact (the bench's runs guessed unit names: 12 not found in one run). `GetProgram`'s description and advice say each include of the program is read on its own by its name (`GetInclude`), as does the compact program hint for `HandlerGet` `PROGRAM` and `INCLUDE` (Codex had called `GetProgram` on ten includes). The Codex client page asks for one line before each source read on why it reads the whole object or only a unit: on the bench (one case, two runs), whole-object reads fell from 48 to 18 a run when Codex was asked for that line. See [Client configuration](docs/user-guide/CLIENT_CONFIGURATION.md#codex).
- **Shipped tool profiles follow task steps** (2026-12-17). The twelve task profiles serve the tools named in their guide steps and in linked workaround steps. Tool hints grant nothing. Analytics profiles grant read-only SAP tools directly and include script-run tools where the guide has a scripts route. Shipped profiles on tiny select the task guidance and keep its fixed tool list. These rules supersede the December 16 profile derivation. See [Tool profiles](docs/user-guide/ACCESS_RESTRICTIONS.md#tool-profiles).

- **Script authoring guides encourage reuse** (2026-12-17). The script hint, the script-generation guide and prompt, and the resource tool advice explain how to keep a working script, improve it and run it again. The user starts the work and chooses which code to retain.

- **Parallel `SearchSource` with `max_hits`** (2026-12-17): on destinations without ADT batch, the caller’s `--requests-in-flight` applies with a hit limit. One shared count stops new targets, in-flight targets finish, and the first hits in walk order are returned after the per-object cap. `truncated.by_object_cap` reports a per-object cap only when that object's capped hit list fits in the answer. `truncated.by_max_hits` reports omitted hits or unread targets. When one object's capped hits exactly fill `max_hits` and the per-object cap alone omitted the rest, `truncated.by_max_hits` is false. At an exact hit limit, a sequential scan can report `true` because it left trailing targets unread. A parallel scan can return the same hits with `false` if it already read every trailing target and found no further hits.

- **Profiles v2 completes tool routes for the existing task pages** (2026-12-17). Understanding a development includes direct class, CDS, behavior and service reads. Change impact includes repository lookup, baseline source and transport contents. Change and activate links create and check tools by object type. The `development-change-activate` prompt description now covers creating or changing code and data definitions and maintaining class tests. RAP creation includes request lookup and creation, table and CDS writes, and the class update that binds the behavior pool. Run code reads the matching dump and trace profiling can read raw trace views. Profiles that can start a background run include the tools to read, list and discard its result where the host serves them.

- **Profiles v2 merges and renames task pages** (2026-12-17). `analytics/explain-report` and `analytics/document-development` merge into `analytics/understand-development`. `analytics/find-usages` becomes the list-only branch of `analytics/change-impact`. `development/run-class-or-fm` becomes `development/run-code`, and `support/dump-analysis` becomes `support/diagnose-incident`. Dump reproduction moves to `support/debug`. The previous use-case IDs are retired from page URIs, profile selection and the `FindTool` use-case filter. The task prompts use the new names. Workaround pages remain readable, with `workaround/run-sequence` linked from `run-code` and `workaround/logs` linked from `diagnose-incident`. `workaround/*` IDs are retired from profile selection. In the core and compact script libraries, `analytics/explain-report.js` and `analytics/document-development.js` merge into `analytics/understand-development.js`. Its `@input anyOf` lists `root`, `packages` with optional `transports`, or a single `transport`. `analytics/find-usages.js` merges into `analytics/change-impact.js`, whose `@input anyOf` lists `root` for an impact assessment or `targets` for direct users. The old composing script URIs are retired.

- **`GetSourcePart` and compact `HandlerGetPartial` `targets` answer terse by default** (2026-12-17, owner-approved fix wave after the E19 measurement: ~600 B of envelope per unit read). `GetSourcePart`, the granular unit reads, `GetProgramMain` and compact `HandlerGetPartial` (`targets`, `read`) take `detail`: `terse` (default) answers each part as one head line — type and name, include, lines (`of` the unit's count for a range), the include's `source_hash` (what `UpdateSourcePart` takes with the include; it takes no `etag`) — then its lines; an expanded handler's segments carry their include and lines, no hash. `full` answers the JSON answer with its typed record, as these tools answered before. A 4-line method: 221 B at terse against 598 B before. **Migration:** a script or client that reads `GetSourcePart`'s or compact targets' JSON fields or `structuredContent.answer.data.parts` passes `detail: 'full'` (the shipped corpus scripts do).
- **The use cases read by name: the lists first, then one unit at a time** (2026-12-17, owner-approved, granular reads spec decision 5). `explain-report`, `change-impact`, `find-usages`, `document-development`, `change-activate`, `debug`, `dump-analysis` and `trace-profile` name the granular reads in their steps: the lists to learn names and lines (`ListClassMethods`, `ListProgramEvents`, `ListProgramForms`; compact `HandlerGetPartial` with `list` `METHODS`, `EVENTS`, `FORMS`), then the unit by name (`GetMethodBody`, `GetMethodSignature`, `GetClassDefinition`, `GetEventBody`, `GetFormBody`, `GetFunctionModuleSignature`, `GetFunctionModuleBody`; compact `read` with its value), a large unit in a range of the include lines its list gives, a unit no list names (a dialog module, a local class's method) by its address with `GetSourcePart`, a place no unit names by a search inside the object; the whole reads stay named where a step needs the whole object. The class, program and function hints give each granular read its advice — what it answers and how large (a list: names and lines, no source, small; a unit: its own size) — with no order of calls; `GetObjectOutline`'s advice says its refs are short and the methods, events and forms are also listed by name; `ListClassMethods` and `GetSourcePart` say a local class's methods are read by address, their class as `scope`. On compact, `HandlerGetPartial`'s advice in each hint names its `read` and `list` values, and the hint shows them by example (`- By name:`, an event with its `include`, a form in an include-numbered range). A guide link may name a compact value of another field than `part` (`compactField`: `HandlerGetPartial` `PROGRAM` list `EVENTS`), served only where that field's enum lists it; a group's own advice falls back to the tool's own where the values it names are cut. The derived tool profiles follow: core `explain-report`, `debug`, `dump-analysis` and `trace-profile` (compact `dump-analysis`: `HandlerGet.INCLUDE`) gain the reads their steps name; nothing is removed, and every grant of an analytics page is still a read.

- **The outline's refs are short: no repeated address, no handler list** (2026-12-17, owner-approved, decision 4): a readable element's `ref` in `GetObjectOutline` `view: "parts"` and the compact index and parts views (text and structured content) is now `<index>.<check>` — its place in the outline the server read and 8 hex digits of a SHA-256 of its identity — instead of the analyzer's ref, which repeated the element's address and, for an event, every handler name of its include. `GetSourcePart` (and compact targets) read such a ref against the outline at the call's version (one outline read, kept by the read buffer); an element whose identity changed, or an index past the outline, is `not_found` beside the other targets' parts. An analyzer ref from an earlier answer still reads as before. On a report of 40 event blocks in two includes and 30 forms, the parts view of events and forms is 27.8 KB, 98.7 KB with the analyzer's refs.

- **Reading one unit by name, and finding a place inside one object, are told** (2026-12-16, owner, after the measurement: models never used them). The `program-include`, `class-interface` and `function` hints say: when you know the name of a form, method or module, read it by name; when you look for a place in the code, find its lines with a search in the object, then read around them. For a program the search spans the program and its includes, each an object of its own (round 4, review: `object_filter` is a glob over the package's object names, and a program is scanned in its main source alone). The advice says what each answers and how large: `GetSourcePart` (compact `HandlerGetPartial`) a unit by its address — its type and name — its own size, with no structure read first; `GetProgram`, `GetInclude`, `GetClass`, `GetInterface`, `GetFunctionModule`, `GetFunctionInclude` (compact `HandlerGet`) `start_line` / `end_line` those lines alone and part `size` the size alone; `SearchSource` (compact `HandlerSystem` `search_source`) with `object_filter`, a glob over the objects' names in the packages given: a class searched in its source and local includes, a function group in its modules and includes (each hit naming the module or include and the line in it), a program in its main source alone — its includes are objects of their own, reached by a mask of the name they share with it (`ZREPORT*`) or each by its name; a snippet is the matched line alone (no context lines), a line per hit. `GetSourcePart`'s description says an address is the element's type and name and lists the codes the analyzer matches in an outline (forms `PROG/PU` / `FUGR/PU`, events `PROG/PE`, dialog modules `PROG/PM`, local classes `PROG/PL` and their methods `PROG/PLM`, class methods `CLAS/OM`, interface methods `INTF/IO`, function modules `FUGR/FF`), in place of "Copy targets from the outline parts view"; compact `HandlerGetPartial`'s `targets` the same. explain-report follows the flow by the names the code calls, reading each unit by name, and finds a place by searching the program and its includes, reading around its lines; its structure step and document-development read units by name instead of whole (owner, 2026-12-16: whole-source reads become script-only in a later task). support/script-generation no longer has a step on saving a script run more than once (owner: a model never knows that on the first run); following a run by its handle and stopping it moved into the time-limit step.

- **`UseProfile` switches to the profile the user named** (2026-12-16, owner): its description says "Switch to the profile the user named. When the user has yet to name one, agree one with the user first (the choose-profile prompt)." in place of "Agree the profile with the user first"; the Streamable HTTP sentence stays on HTTP alone, and the prompt is named only where served.

- **The general guides give the method, the use cases pick the tools** (2026-12-16, owner, after the guides audit: models read `RFBILA00` as outline plus parts because the instructions, the `program-include` hint, the advice and explain-report's own steps all said so). The server instructions, the index, the tool hints and their per-tool advice state the method and what each tool answers, never an order of calls or a cheapest read: know an object's structure before you read it; read whole what you must understand; read a single unit where the question is about that unit. The instructions no longer say "Do not read a program's source whole before that"; they say a use case names the tools of its steps and the tool hints it links say how each object class is built, read and changed. The advice says what each read answers and how large it is next to the source (`GetObjectOutline` and compact `HandlerGetPartial`: view `kinds` small, view `parts` of a large program a large share of its source even narrowed by element type — measured on RFBILA00, 202 KB of source: 163 KB on the wire for two element types; a compact function module takes no view; the `Get<Type>` reads as large as their source; `GetIncludesList` and `GetMainPrograms` names alone); the compact `HandlerGet` line naming `HandlerGetPartial` shows only on the class, program and function hints, no longer on cds, ddic, rap, package or transport. The index lines of the class and program hints say "read, change, …" (no longer "read in parts"); `FindGuide`'s schema says a tool hint holds "its method, what each tool answers and how large, its pitfalls" and a use case "what to read next with the tools its steps name"; `GetObjectOutline`'s `view` says `kinds` is "the smallest answer", no longer "and the first read". Its description's note now states the views as facts, with no order of reads: "View \"kinds\" counts the elements by type and include, the smallest view; view \"parts\" gives the elements of the types chosen with their interfaces and addresses, narrowed by element_types, element_name and parent. Detail shapes the default outline alone." (it said "Start with view kinds … then read only the types you need …", and broke the description rules' words of form). The advice lines that choose between tools by cost stay as they were: `UpdateSourcePart` / `HandlerUpdatePartial` "Prefer it for a small change", the whole updates' pointer to the partial update, `GetInactiveObjects`, `RunAbapUnit`, the package, search, where-used, SQL and trace reads' cost lines. The `function` hint no longer says "Read the group first"; the core `runtime-trace` hint says a run with `profile: true` schedules its own trace, as `trace-profile` does. The use cases name the tools of their steps beside the hint links they keep: explain-report knows the program's structure (`GetIncludesList`, `GetObjectOutline`) and reads its events and what they call by their names (`GetSourcePart`; compact `HandlerGetPartial` by object type), the function modules it calls by name with their signature and their group's global data (`GetFunctionModule`, `ListFunctionGroupIncludes`, `GetFunctionInclude`), finds a place by a search in the object and reads around its lines (`SearchSource`, then `GetInclude` / `GetProgram` with a line range), and names `GetTextElements` and `GetDdicFields` in their steps; document-development reads by name the units that carry what each object does (the outline lists them, `GetSourcePart`, `GetFunctionModule`, `ListFunctionGroupIncludes`, the in-object `SearchSource`; compact `HandlerGetPartial` by object type) and names its package and transport reads (compact `HandlerGet` `PACKAGE` part `contents`, `TRANSPORT`); change-impact, find-usages and debug name the outline and the part reads; change-activate the part and whole reads and `ListTransports` / `CreateTransport`; dump-analysis and trace-profile the part reads; compact trace-profile names its schedule, run, list and view; the compact function group's includes are `HandlerGetPartial` `FUNCTION_GROUP` (its `HandlerGet` reads the metadata alone); the `logs` and `field-catalog` workarounds name the dumps list and the field list. A hint link still grants its tool group to a profile; the profiles change only by the tools the steps now name: debug, dump-analysis and trace-profile gain the outline and part reads (compact `HandlerGetPartial` by object type), compact explain-report `HandlerGetPartial.CLASS`.

- **An analytics profile grants its hints' reads alone, and the analytics pages link what their steps read** (2026-12-16, owner, after matrix 2: every core `rfbila00` run under `analytics/explain-report` needed `GetFunctionModule`, `GetWhereUsed`, `GetFunctionInclude`, `SearchSource`, `SearchObject`, `ListFunctionModules`, `ListFunctionGroupIncludes`, which the profile lacked, and called 16 of its 110 tools — the rest were the writes of the hint groups it granted whole). From a tool hint a page links, an analytics profile now takes only the tools whose description opens with `[read-only]` (lib's new `isReadTool(tool)`, exported from `@mcp-abap-adt/lib/embeddable`); a development, support or workaround profile keeps the group whole, writes included (the debugger on `support/debug` and `support/dump-analysis`, the trace schedule on `support/trace-profile`). The analytics pages link what their steps read: `explain-report` the function hint (a called module and its group's includes), `SearchObject` and `SearchSource` (an object named by a text) and where-used (the program's consumers), its answer naming who starts or uses the program; `change-impact` and `find-usages` read the users' code through the class, program and function hints where the corpus is not served; `document-development` lists where each object is used. `analytics/explain-report`: core 110 → 75 grants, compact 98 → 64; `tools/list` on stdio core 106 KB (75 tools), compact 53 KB (21 tools). Under an analytics profile `--tool-prompts=on` lists `get` alone of the operation prompts: no write tool is served.

- **The library's `impact` asks where-used for a hop's targets in parallel groups** (2026-12-16, owner: in the scripts, no product change): one `GetWhereUsed` (compact `HandlerSystem` `where_used`) call for many `objects` is one ADT batch, which SAP answers object after object — measured on a SAPMV45A where-used graph of 1 884 targets, 33 s with 4 or 16 SAP sessions alike. `impact.js` (and with it `find-usages` and `change-impact`, which run it) now splits each hop's targets into balanced groups of neighbours, as many as the run's parallel calls (`mcp.parallelCalls`, `--script-parallel-calls`, 16 by default) and never more than targets, and calls where-used once per group, the groups side by side on their own session keys. The graph is the same — nodes, edges, gaps and their order —; a group whose call fails is a `where_used_failed` gap for each of its targets, as a failed hop call was for all of them, and the other groups' answers are kept.
- **The operation prompts are off by default; `--tool-prompts` turns them on** (2026-12-16, owner): a binary lists only the prompts that run a script or are tailored to a use case — the guides' prompt catalog, its tools and scripts prompts, the workaround ones included. The nine operation prompts, each the start of one tool's work (`create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`, `transport`), are listed only with `--tool-prompts=on` / `MCP_TOOL_PROMPTS=true` / YAML `tool-prompts.enabled: true` (`on`, `off`, `true`, `false`; any other value refused at startup in fixed words, `Invalid --tool-prompts: must be on, off, true or false`, the value not repeated), before the catalog as in 26.5; off, `prompts/get` answers one as an unknown prompt. With `--guides=off` too, no prompt is listed and no `prompts` capability is declared. In every binary's table beside `--guides`. lib: `BaseMcpServer`'s `toolPrompts` option (default `false`; `StdioServerOptions.toolPrompts`, `StreamableHttpServerOptions.toolPrompts`), `IServerConfig.toolPrompts`, and from `@mcp-abap-adt/lib/config` `TOOL_PROMPTS_ROW`, `TOOL_PROMPTS_CLI`, `TOOL_PROMPTS_ENV`, `TOOL_PROMPTS_YAML`, `parseToolPrompts` and `toolPromptsRefusal`. A plain registration (`registerOnServer`) registers no prompt, as before; `registerAbapPrompts` is unchanged. See [Migrating to 26.6.0](docs/MIGRATION-26.6.md#the-operation-prompts-are-off-by-default).
- **A task whose run `StopScript` discarded answers `cancelled`, not "not found"** (2026-12-16, owner; task 14b): `StopScript` (compact `HandlerScriptStop`) still discards an ended run, as released (`{ handle, state: "discarded" }`, `script_run_discard_failed`). The owner now keeps a trace of each discarded run — its handle and its task's times, never its result — under the session it was discarded in, so `tasks/get` answers the task `cancelled` with the `statusMessage` "The run was discarded by StopScript after it ended; its result is gone." and no `result`, and `tasks/cancel` / `tasks/update` acknowledge it, until the session ends. Checked by the caller's session as a live run is: another session's caller and an unknown task id get the same `-32602` not found. No timer, no limit; on Streamable HTTP the task's route stays with its long session. On the bench a client had retried `tasks/get` of a discarded task for five minutes.
- **A leftover-session record says when its logoff was written** (2026-12-16, owner; task 14b): a stdio process's runtime file is written again with `logoff: "written"` and `logoff_written_at` (its `written_at` kept as the session's last write; a connection without `disconnect()` is never marked) once its connection's logoff was written (`whenLogoffWritten`, before the forced close's await of the writes settles), and is still deleted only once SAP's answer was seen. `ListLeftoverSessions` (compact `HandlerLeftoverSessionList`) answers each session's `logoff`: `written-unanswered` — its process wrote the logoff and ended before the answer (the forced close: a client that sends a second signal 100–200 ms after the first, which every Claude Code and agy stdio run on the bench did) — or `unwritten`. Nothing else changes: no timer, the same files kept and deleted. Measured 2026-12-16 over the local tunnel on HTTP: in 3 of 3 forced closes SAP ended the session whose logoff had been written. A record written before 2026-12-16 carries no mark and is listed `unwritten`, whatever happened to its logoff.
- **The 2026-10-19 note on the forced close no longer describes the current code** (2026-12-16): the entry "The orderly end lets every logoff finish" (26.x, measured 2026-10-19) says a session whose logoff went out right before the process ended stayed until SAP's timeout. Measured 2026-12-16 with the current forced close, which awaits each logoff's write before it exits (local tunnel, HTTP; HTTPS and a direct remote path not measured), 3 of 3 such sessions were ended by SAP. That entry is left as it was written.
- **A task's result is how to wait for its run** (2026-12-16, owner; task 14b): the task route of `RunScript` (compact `HandlerScriptRun`) and the scripts guide add that the client is given the run's result when it ends, which is the way to wait for it, and `GetScriptRun` (compact `HandlerScriptGet`) says a run the client follows as a task reaches the client with its result when it ends, rather than by reads there. Text only: no tool waits and nothing counts time. On the bench, models holding a task read the run every second until it ended.
- **A long session's close is refused while it holds a lock; otherwise it stops its script runs** (2026-12-15, owner): Streamable HTTP `SessionClose` (compact `HandlerSession` `action: 'close'`) answers `long_session_locked` while a lock is held in the session — the instance's own (`HandlerLock`) or one a script run still running in it took — since an object was locked for a change and the close must not log off under it; nothing is stopped and the session goes on. The answer, to that session's caller only, lists each locked object as data — `{ object_type, object_name, lock_handle }` for the session's own lock (unlock it with the tool that took it, its `lock_handle` and the `state_handle`), `{ object_type, object_name, run }` for a script run's (released when that run finishes or is stopped: `StopScript`, compact `HandlerScriptStop`, whose cleanup unlocks it), `{ run, in_flight: true }` for a run's lock call not answered yet — beside fixed words; a function include is listed as the unlock takes it, its own name in `object_name` and its group in `function_group_name`, so the entry is copied into the unlock. Without a lock it closes as before, and every script run of the session still running is stopped (`stopped_by: 'session_closed'`), its unread answer not kept; its task's route goes with the session, so a later `tasks/get` answers not found (no record is kept after the close). Before, the close logged off under a held lock, which released it. `held.locks` in the close's answer is now always 0 (kept so the answer's shape is unchanged). lib: `LongSessionPort.heldLocks()` (the instance's `HeldLocks` and the running runs' `RunHeldLocks`, read through `ScriptRunOwner.heldLocksOf`), `HeldLocks.held()`, a lock's object kept by `hold(…, object)`, `RunContext.heldLocks?()`, `LONG_SESSION_LOCKED_WORDS`. See [the stateful session guide](docs/architecture/STATEFUL_SESSION_GUIDE.md).
- **explain-report and document-development run the two graph runs side by side** (2026-12-16, owner: keep parallelism only where it gains): `call-graph` and `dependency-graph` read only the corpus, so they run at once — two `RunScript` (`HandlerScriptRun` on compact) calls on session keys 0 and 1, with `mcp.parallelCalls` 1 both on key 0, one after the other; a script still cannot call `RunScripts`. Both runs only read resources, so no SAP session is opened for them. The record of the runs keeps the order corpus, call-graph, dependency-graph whatever order they end in, and a failed run ends the script with the error of the first that failed in that order once both ended, with no record written.
- **A guide page never tells the model to call a tool it lacks** (2026-12-15, owner): a step of a use case or workaround whose tools are served to a script and not to the model — tiny, or a tool a narrowing leaves script-only — is worded as a call inside a script of the model's own (`In a script of your own, with mcp.call: …`, the scripts guide named after it), the one wording the scripts prompts' tiny lines use too; a step whose tools neither may call is left out, as before. Where the model holds the tools (core and compact) every page renders byte for byte as before. `explain-report`'s two hint-only steps (selection texts, a table's field list) now need their tool (`GetTextElements`, `GetDdicFields`; compact `HandlerGet`) served to the model or a script: where it is denied to both, they leave the page. Every tiny page with such a step is re-recorded (the three analytics use cases that take a tool, change-activate, create-rap, run-class-or-fm, debug, dump-analysis, trace-profile, helper-class, version-history).

- **A scripts prompt is the script route alone; nothing that runs code is listed on legacy** (2026-12-15, owner): a catalog scripts prompt shows one run of its library script, what the run does (its header's description), what follows it (the three analytics use cases that read a corpus: the excerpt script on the index the run answered) and the read notes — one numbered step, never the page's own steps; on tiny, whose model calls no ABAP tool, the page's steps that need a tool stay, worded as calls inside a script of the model's own where a script may call that tool. `ProviderView.codeRuns` (`statedCodeRuns`: `false` on `legacy`, where nothing runs code through ADT but synchronous ABAP Unit, which no run path uses) is a new required view field: the library shows no script without it, and the catalog's scripts and per-script prompts require it (the link `{ codeRuns: true }`). A tools prompt never mentions a script: a step a page words as work inside a script (`inScript`: change-activate's and debug's one-script steps, create-rap's per-stage script, helper-class's and run-sequence's, find-usages's advice to run many lists in one script, now a step of its own) is left out, and the scripts guide is not named — so `change-activate` and `debug` gain call-by-call steps beside their one-script ones (core: write, check, `ActivateObjects`; `DebugStartListener` and `DebugWait` as two calls at once, `DebugGetStack`, `DebugGetVariables`, `DebugStep`, `DebugStop`; compact: `HandlerLock`, `HandlerUpdate`, `HandlerActivate`, unlock; `HandlerDebugSession` `listen` / `attach` / `end`, `HandlerDebugMaintain` `getStack` / `getVariables`, `HandlerDebugStep`), and on tiny a one-script step is never worded as a script call; it is listed only where one of its steps can be taken (a served tool, tool hint or workaround); `analytics-document-development` requires a read of a package's or a transport's objects. `support-dump-analysis` takes `dump` (an id, or the user, time or program to find it by); a script member without a description generates no prompt. Legacy lists no prompt.
- **lib keeps the operation prompts and the launch words** (2026-12-15, owner; prompt catalog spec §6, decisions 3, 6 and 10): the analytics prompts with two routes (partial reads and the script, `Script route only:`) are gone, replaced by the guides' catalog. lib: `PromptName` names the nine operation prompts only; `AnalyticsScript`, `AnalyticsPromptName` and `PromptSource.servedScripts` are removed, `promptSourceOf` takes no served scripts; `analytics.ts` keeps the client words, the launch, read and explain paragraphs, `clientArgument` and `clientOf`. A server instance builds the prompt kit of its view (`promptKitOf`, exported from `@mcp-abap-adt/lib/embeddable`, with `runToolOf`) and registers its providers' prompts after the operation prompts, on legacy too (the view reads it as on premise); `PromptKit` gains `client`, `argument`, `parseJson` and `literal`; `registerPrompts` takes `ProvidedPrompt`s. `registerAbapPrompts` registers the operation prompts alone.
- **The use case `where-used` is `find-usages`** (2026-12-15, owner; prompt catalog spec §6, decision 2): `mcp-abap://guide/usecase/analytics/find-usages`, named like its library script, so that it does not clash with the `where_used` operation prompt; its text is unchanged.
- **A library script is hidden by its system kind, the dispatch values it names and the scripts it runs** (2026-12-15, owner; prompt catalog spec §6, decisions 4, 5 and 7). Three header tags: `@kind onprem|cloud` — the script is listed only where the server states that kind — an instance's stated `systemType` (its option, else `SAP_SYSTEM_TYPE`) or an exporter's `systemType`, `legacy` read as `onprem` (owner, 2026-12-15) — and nowhere where it states none; every workaround script, core and compact, carries `@kind onprem` (their function modules are checked on premise only), so on cloud and with no system type they are neither listed, nor read, nor run (`resource_not_available`). `@calls <tool> <value>` — the one value of a dispatch field (`object_type`, `action`, `operation`, `target_type`) the script sends: it is shown only where the tool's registered schema offers that value, so a denied value hides it (`HandlerCreate.CLASS` denied hides the compact workaround scripts, which name `HandlerCreate`, `HandlerLock`, `HandlerUpdate`, `HandlerActivate`, `HandlerProfileRun` and `HandlerDelete` with `CLASS`; the compact analytics scripts name the values their calls send — `classes` `HandlerGet` `CLASS`, `INTERFACE`, `LOCAL_*` and `HandlerGetPartial` `CLASS`, `INTERFACE`; `corpus` and `development` `HandlerGet` `PACKAGE`, `PROGRAM`, `INCLUDE`, `TRANSPORT` and `HandlerSystem` `search_object`; `impact` `HandlerGet` `PACKAGE`, `TRANSPORT` and `HandlerSystem` `where_used`, `search_object`). This supersedes the catalog rule of 2026-12-13, "the catalog checks tools only": the catalog now checks the values a script names too; a value it sends but does not name is still refused at the call. `@runs <group>/<name>` — a script it runs by its URI: it is shown only where each is shown and a script may run a script (`nestingDepth` ≥ 1). A malformed tag is refused in fixed words (`@kind must be onprem or cloud`, `@calls takes a tool and at most one value`, `@runs names <group>/<name>`). A catalog's `Calls:` line names each value beside its tool. lib: `ProviderView.systemKind` (and `ProviderViewInput.systemKind`, required), the stated kind on `BaseMcpServer` and `HandlerExporter` views; `offersValue(tool, value)` and `DISPATCH_FIELDS`, the one dispatch-value check the guides' tool links and the library share; `ResourceProvider.prompts?(kit)` with `PromptKit` and `ProvidedPrompt`, registered by nothing yet; the embeddable entry exports `Caller`, `AbapSystemKind`, `AnalyticsClient`, `PromptArgumentsSchema`, `PromptInstruction` and `PromptStep`. guides: three new links — `{ kind }`, `{ caller, link }` and a tool link's `compactPart` — and `servedTool(view, names, caller?)`; a guide page states no caller and renders byte for byte as before (`promptLinks.test.ts`). The script-library: `LibraryHeader.calls` is `{ tool, value? }[]`, with `runs` and `kind`; `visible(script, view, scripts)`. See [the library's README](script-library/README.md#the-header) and [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#the-script-library).
- **The analytics scripts: a standard root's scope, overviews, shorter answers** (2026-12-15, owner; pilot and arc-1 evidence in the bench repo's `results/20261215-arc1-scope.md`), core and compact:
  - `corpus` from a standard root (no namespace, no `packages` / `namespace` / `development` given): no development of its own — SAP's packages are no development — so it reads the root, its logical database and what the root calls, each whole and not followed; what the logical database calls is one step outside, as outlines. A root's logical database is read whole with it for any root (still outside the development). RFBILA00 on the test system: 67 objects, 1,769 units, 72 s (before: 989 objects, 19.5 min, a 62 KB answer). `development.js` and `impact.js` take no package by default for a standard root or first target either.
  - `corpus` answers `overview_uri` — a small resource with each object by role and the URI of its own resource — and no longer `read` or `by_depth` (both in the index); `resources` and `next` lead with the overview.
  - `impact` from an index targets the corpus's development and what it changes, not the standard objects read to explain it; its `by_depth` moved from the answer to its graph.
  - `call-graph` writes an overview (each object of the corpus with the URI of its slice: its calls and its callers) and the objects called outside the corpus apart; `excerpt` takes `format: 'lines'` (`<INCLUDE>:<line> <text>`).
  - The analytics catalog and the explain-report use case show what `mcp.call`, `ReadResource` and a run answer inside a script, with three helpers (`data`, `read`, `run`).
- **`GetInclude` answers its source as `GetProgram` does** (2026-12-15): `{ success, include_name, version?, part: 'source', source }` instead of the bare text, so a script reads every source read the same way (`version` present when the call gave one). Compact `HandlerGet` answered this shape already.
- **A compact `listen` that SAP refuses leaves nothing to stop** (2026-12-13), for the model's debugger as for a script's: a 409 (a listener already held) or a refusal for the user, with nothing armed, adds no `stopListener` obligation at the debug state's stop: a stop sent for it would have ended the holder's listener and deleted its breakpoints. A stop may still follow when another listen of the state was accepted, when something was armed, or when a stop was already owed; a listen that fails otherwise, or by a throw, still owes it.
- **What a script may call** (2026-12-13): the script view now holds the debugger's tools and `RunScript` / `HandlerScriptRun`; it no longer copies the model's run tools, so a script's call of a run tool its view lacks answers "not found" (on the exporter's paths and on a strategy-backed server, "not a tool of this channel"). The descriptions of `RunScript` and `RunScripts`, and the tiny binaries' help, say so.
  - **Migrating:** on upgrade a script may run scripts (one level deep by default) and call the debugger's tools. To keep scripts from starting scripts, an operator sets `--script-nesting-depth=0` (an embedder: `scriptNestingDepth: 0`). No list closes the debugger for scripts alone: a deny of the debugger's tools closes them for the model and for scripts alike, and an embedder that wants them closed for scripts only refuses them in its strategy's `admit`. An embedder states its breakpoint-conflict policy for runs in `debuggerOptions()`.
- **Under a model ceiling no list removes a ceiling tool** (2026-12-12). The exception that let an exact `deny: RunScripts` (or a deny pattern matching only the plural) hide `RunScripts` under a ceiling is gone, for an embedder's own `modelCeiling` too: allow and deny never add a tool to the model's list or take one from it. A ceiling naming `RunScript` still keeps `RunScripts` (`HandlerScriptRun` keeps `HandlerScriptRuns`). `registryOf` and `restrictedStart` apply a tool set's own `modelCeiling` by default (an explicit option wins).
  - **Migrating:** an embedder that passed a `modelCeiling` naming `RunScript` and denied `RunScripts` to keep the model on the single run can no longer do so: a ceiling naming `RunScript` always keeps `RunScripts`. Leave `RunScript` (and with it `RunScripts`) out of the ceiling, or restrict at the script view, which the deny and allow lists still govern under a ceiling.
- **lib types** (2026-12-12): `ToolSet.kind`, `StreamableHttpSurface.kind` and `BINARIES` are widened to `BinaryKind` and `BinaryInventory` (the tiny kinds have stdio and Streamable HTTP binaries only), and `StreamableHttpSurface.binaries.sse` is `string | undefined`.
  - **Migrating:** code that assumed every kind has an SSE binary now checks `binaries.sse` for `undefined` (the tiny kinds have none), and code that switched over `ToolSet.kind` or `StreamableHttpSurface.kind` as the four former kinds handles `BinaryKind`, which adds `tiny` and `tiny-ro`.
- **Dependencies** (2026-12-14): `@mcp-abap-adt/adt-clients` `^49.4.0` (the version reads of the include, the function group and the service binding, and the version lists of the domain and the data element, on premise), `@mcp-abap-adt/adt-strategies` `^0.30.6` and `@mcp-abap-adt/interfaces-adt` `^34.7.0` (root, `server-runtime`, `compact-modify`), from the registry.
- **A function module is taken by its name alone** (2026-12-14, owner), core and compact: every tool that reads or works on an existing function module takes it without its group — `GetFunctionModule`, `GetWhereUsed` and `HandlerSystem` `where_used`, `HandlerGet` `FUNCTION_MODULE`, `GetObjectVersions` / `Get…Versions`, `GetSourcePart` / `HandlerGetPartial`, `GetObjectDraft`, `LockObjectLow` / `UnlockObjectLow` and `HandlerLock`, `CheckObjectLow` / `HandlerCheckRun`, `ActivateObjectLow` / `HandlerActivate`, `HandlerDeletionCheck`, `UpdateFunctionModule` (high and low), `DeleteFunctionModule`, `CheckFunctionModule`, `ActivateFunctionModule`, `RunFunctionModuleUnitTest` (runner sync), `UpdateSourcePart` / `HandlerUpdatePartial`. Without a group the tool sends one quick search for the exact name with the function module search name (`FUNC`) and reads the group from the hit's URI; a name the search does not find is refused `FUNCTION_MODULE_NOT_FOUND` after that search alone. `GROUP|MODULE` and `function_group_name` are taken as before, and a group given is still checked against the module's metadata. Not changed: creating a function module and validating a new one's name, which name a group the module does not have yet. Measured on premise: a quick search without `*` answers the exact name alone. In an agent run, a plain module name was the most frequent failed call (57 where-used and read refusals over the runs).
- **A library script answers what it stored and what to read next** (2026-12-14, owner), core and compact, every group: a script stores its results in session resources and answers `resources` (each URI with one line saying what it holds), `next` (each step that reads on: a resource to `read`, or a library script to `run` with its `args` ready) and only the data the next step needs. The analytics scripts keep their counts and URIs and add both; `corpus` also answers `read`, each object it read with its units, and its `next` names `excerpt`, the two graphs and `impact` with the index as their argument (its count of resources written is now `written`). The workaround scripts store their whole result as one JSON resource and answer only that, their route and helper class (they call `WriteResource`): a consumer that read `lines`, `jobs`, `logs`, … from the answer reads them from that resource now. No size limit of ours applies. The library's unit tests check every run of a shipped script against the contract; the scripts guide, the library README, both `USE.md` and [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#what-a-script-answers) state it.
- **The server instructions open with the entry step** (2026-12-14), core, compact and tiny: the guides' first line says to read the task's use case (`explain-report`, `change-impact`, the others in the index) and, where the library is served, the analytics catalog before any other tool call, and not to read a program's source whole before that; the library adds the analysis chain — `corpus.js` from the object as its `root`, the two graphs on its index, `excerpt.js` for the lines — where it holds those scripts for the set. In an agent run on the compact set one agent read no guide at all and began with the whole program and its index. Whether that agent now reads the guide first is checked in the next agent matrix.
- **Two analytics use cases send fewer reads** (2026-12-14): `change-impact` lists where the object is used directly only where the library serves no `impact` script (which reads those lists itself), and checks the corpus's dynamic call candidates instead of searching the source; without the corpus its source search is scoped to the object's own packages (a search over a whole application package ran for over four minutes in an agent run). `explain-report` reads the selection texts and text symbols, and the tables' full field lists, only when the question asks what a parameter or message means or for a table's fields.
- **A script call a guide shows is one the tool takes** (2026-12-14): the call on a tool hint, a tiny tool page (`mcp-abap://guide/tool/<name>`), FindTool's card and a core guide's script-only line was built from the schema's `required` list alone, so a tool that takes one of two forms showed `{}` — `mcp.call('GetIncludesList', {})`, which the tool refuses. Such tools are now shown with an example of one form (`GetIncludesList`, `GetPackageContents`, `GetPackageTree`, `GetStructuresList`, `GetWhereUsed`, `GetObjectInfo`, `GetObjectsList`, `GetAbapKeywordDocumentation`, `RunScript`, `RunScripts`, `UpdateTableSettings`, `UpdateTextElements`), a compact tool with its first example. A unit test runs every shown call of the core, tiny and compact sets through the tool's registered schema and its rules. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#tool-schema-pages-on-tiny).
- **Source reads answer LF line ends** (2026-12-14): SAP sends source text with CRLF, and inside a JSON answer each `\r\n` is escaped into four characters. Every `Get<Type>` source read (whole or by `start_line` / `end_line`, compact `HandlerGet` too), `GetSourcePart` / `HandlerGetPartial` parts and the version source (`GetObjectVersionSource`, and the diff built from it) now answer the text with LF, and so do the interface texts of `GetObjectOutline` / `HandlerGetPartial` `view: "parts"`; a read with `part: "size"` answers the `bytes` of that LF text (2026-12-16). Line numbers, line counts and `source_hash` are those of SAP's text, so a partial update of the LF text applies as before. Measured on premise: a 5,713-line report answered 220,253 characters, now 208,827 (−5.2 %).
- **The outline's `index` view says each thing once** (2026-12-14): `GetObjectOutline` with a page and `HandlerGetPartial` `view: "index"` list each include once (`includes`, an element naming its include by index), leave out an empty `scope` and a `readable: true`, and give a `ref` only to an element another element of the outline shares its type and name with — any other is read by the short address `{ address: { type, name } }`, which the answer's new `read_with` line states; the address a `ref` encodes is no longer repeated beside it. The structured answer's elements drop the address and the `ref` the same way. Measured on premise: a 271-element report index answered 95 KB of text and 137 KB of structured content, now 26 KB and 85 KB; a function group's, 76 KB and 109 KB, now 23 KB and 71 KB. See [Source parts](docs/user-guide/SOURCE_PARTS.md).
- **The package description no longer names an embeddable MCP server** (2026-12-14): `@mcp-abap-adt/lib`'s `package.json` description, the README's package table and the installation guide say an application puts the tools on its own MCP server (`HandlerExporter`) or subclasses the server base (`BaseMcpServer`), as `EmbeddableMcpServer` is removed.
- **Release** (2026-12-12): `scripts/publish-all.sh` and `scripts/verify-registry.mjs` read the package list and its order from `tools/release-dirs.json` (23 packages).

### Removed

- **The `support/script-generation` profile is removed** (2026-12-17). This supersedes the profile references in the 2026-12-16 entries. Remove `--profile support/script-generation` from the launcher configuration and open the `support/script-generation` guide or use the `support-script-generation-script` prompt from the regular catalog.

- **HTTP+SSE is removed (breaking)** (2026-12-15, owner): the SSE transport's server, its four binaries and their packages — `mcp-abap-adt-sse` (`@mcp-abap-adt/sse`), `mcp-abap-adt-sse-ro` (`@mcp-abap-adt/sse-ro`), `mcp-abap-adt-compact-sse` (`@mcp-abap-adt/compact-sse`), `mcp-abap-adt-compact-sse-ro` (`@mcp-abap-adt/compact-sse-ro`) — their four registry files (`server-sse.json`, `server-compact-sse.json`, `server-sse-ro.json`, `server-compact-sse-ro.json`), their four Docker variants and images, and `@mcp-abap-adt/server-runtime/sse` and `/sse/server` (`SseServer`, `readSseConfig`, `SSE_PARAMETERS`, `sseHelp`, the launcher). The release is twelve binaries in twenty-one packages. Streamable HTTP serves the same tool sets: `mcp-abap-adt-http`, `-http-ro`, `-compact-http`, `-compact-http-ro`, one `POST` endpoint (default `/mcp/stream/http`, port 3000), the `x-sap-*` headers on every request, state in a long session (`SessionOpen`, `state_handle`). A start that passes an `--sse-*` option or an `sse:` YAML key is refused `SSE was removed in 26.6.0; use mcp-abap-adt-http`. lib's exported types lose `'sse'`: `ServedTransport`, `NativeResourcesTransport`, `TransportType` and `IClientInfo.transport` are `'stdio' | 'http'`; `BINARIES.sse`, `TRANSPORT_GONE.sse` and `StreamableHttpSurface.binaries.sse` are gone, and `binaryOf` returns `Binary`. See the [26.6 migration note](docs/MIGRATION-26.6.md). The published SSE packages are deprecated with this release, each with a pointer to it.
- **`EmbeddableMcpServer` is removed (breaking for an embedder that imported it)** (2026-12-14, owner): no server of ours used it — `StdioServer`, `StreamableHttpServer` and `SseServer` extend `BaseMcpServer` — and only tests built a server over an injected connection, which they now do with their own helper (`src/__tests__/helpers/TestMcpServer.ts`, not shipped). `@mcp-abap-adt/lib/embeddable` no longer exports `EmbeddableMcpServer`, `EmbeddableMcpServerOptions`, `EmbeddableMcpServerBaseOptions` or `EmbedderScriptRuns`; the rest of the entry (`BaseMcpServer`, the owners, stores and strategies) is unchanged. What a consumer on the old contract does now: put the tools on its own `McpServer` with `HandlerExporter.registerOnServer(mcpServer, () => connection)`, stating `systemType` (and, as before, `scriptRuns`, `abapGitEndpoints`, `systemContextResolver`, `systemContextRules`, `accessChecks`, `includeData`, … as exporter options); the 26.2.0 `scriptRuns` option of the removed class (`{ owner, tools, scope }`, deprecated since 26.3.0) is the exporter's `scriptRuns` (`{ owner, tools: defaultScriptTools() }`). Its `exposition` and `readOnlyDedupStrategy` options have no exporter twin: the exporter's `include…` options choose the groups, and a custom dedup strategy is the third argument of `ReadOnlyHandlersGroup`. An embedder that needs a server instance (background runs through `backgroundRuns`, the debugger, a long session) subclasses `BaseMcpServer` and hands it `HandlerExporter.createRegistry()`. See [Handler Exporter](docs/architecture/HANDLER_EXPORTER.md).

### Fixed

- `GetObjectVersionSource`, `GetObjectVersionDiff` and the version tools by kind take only a version address of the named kind on the connected system, and `RuntimeGetGatewayErrorLog`'s `error_url` only an address of the Gateway error log there. (2026-12-19)
- Core and Compact enhancement reads report invalid ADT responses as failures at every detail level. Both recognize named plug-ins directly under the enhancements root, and a valid empty enhancements document still yields an empty result. An empty implementation-source response now yields an error that says the name may not exist. Invalid node structure bodies fail the enhancement walk. (2026-12-19)
- Nested enhancement reads use the main program that listed each include. A batch retains separate results when two programs list the same include, and namespaced program contexts use an encoded URI segment. (2026-12-19)
- Compact enhancement bindings use full detail when only `detailed: true` is supplied. Named enhancement reads validate name aliases and read options, accept explicit terse detail, and appear in the background description. Both surfaces accept nonnegative integer counts, and Compact requires a nested enhancement read when `max_includes` is supplied. (2026-12-19)
- Compact enhancement reads require `FUNCTION_GROUP` for function groups, including when callers previously used `PROGRAM` with a `SAPL<group>` name. Core keeps its alias. (2026-12-19)
- The Core `get` prompt covers named enhancement implementations and spots. Compact's capability tables include the enhancement arguments and search terms. (2026-12-19)
- Enhancement source reads preserve ABAP that contains markup literals and refuse truncated XML replies. (2026-12-19)
- Compact publishes enhancement options only for the hosts that use them and refuses them on other reads. A named implementation read takes its name alone. (2026-12-19)
- **A logical database's program is found by search** (2026-12-17, the bench's profiles v2 run; measured on premise): SAP files the program `SAPDB<ldb>` under its logical database (TADIR `LDBA`), so a quick search typed `PROG` answered nothing for it and its package lists the logical database (`LDBA/L`), not the program. `SearchObject` sends exactly the one search it is asked for (owner); its type argument (core, and compact `search_object`) says a logical database's program (`SAPDB<ldb>`) is filed as `LDBA` — search it with `LDBA` or untyped, either answers it as `PROG/P`. `SearchSource` scans a listed logical database as its program (`SAPDB<ldb>`, a namespace kept in front), so `object_filter` names it and `object_types: ["PROG"]` reads it; the program's own includes are ordinary includes, listed and scanned in their packages.
- **Compact `HandlerGetPartial` takes a function module's own name as `name`** (2026-12-17, the same run: Claude sent it twice a run and was refused): `read` `FUNCTION_MODULE_SIGNATURE` / `FUNCTION_MODULE_BODY` of a `FUNCTION_MODULE` reads `object_name`; a `name` naming the same module is accepted, another module is refused in words saying so.
- **Claude Code can call `ListClassMethods` and compact `HandlerGetPartial` again** (2026-12-17, the bench's profiles run): their output schemas published a method's `[first, last]` span as a tuple (`items` as an array, draft-07), and Claude Code refused the whole tool (`items value must be ["object","boolean"]`); the span is now an array of two lines — the answer is the same two numbers. A guard walks every published input and output schema of every set, transport and system type and refuses an array-valued `items` or `additionalItems`.
- **At `detail: medium` the structured answer is the medium text's answer** (2026-12-17, owner's rule; measured in the bench's direct replay): Claude Code hands the model the structuredContent in place of the text, so a typed answer richer than the text was a second, larger copy. `structuredContent.answer` at medium is now `{ kind: "answer", detail: "medium", data }`, `data` the JSON the text carries (`MediumTextArm`), decided in the one seam that already answers the terse text at `terse` (`structureAt`): `GetWhereUsed` medium was 12.5 KB beside 2.8 KB of text (4.6×), `SearchObject` 2.5×, the standard `GetObjectOutline` 2.6×. Typed records stay at `full` and `raw`; the analytics scripts that read where-used, package-contents and search records ask `detail: "full"`. Migration: [MIGRATION-26.6.md](docs/MIGRATION-26.6.md#structured-answers-follow-detail-changed).
- **No second copy inside a structured answer** (2026-12-17): `SearchObject`'s typed answer no longer repeats the document (`document`), the standard outline's full answer the tree (`outline`), an item error's `details` its `code` and `message`. The outline `index` view's structured answer is the window as its text lists it (it was 3.8× its text); a `parts` element carries its type, name and scope without a record identity. `GetObjectsByType`, which answers its terse list alone, answers that text as its structured content.
- **`full` where-used and the standard outline are larger than their text by design** (owner, 2026-12-17): their typed records carry the resolved using objects and counts, and each outline element's record, which the analytics scripts read and no text level carries as JSON. They are held at their measured ratios; every other route, view and level is under the rule.
- **The guard walks every structured tool at every detail** (2026-12-17): `terseFollowsDetail.test.ts` calls every served tool that answers structured content, core and compact, at every detail it takes: structuredContent at most 1.2 × its text + 512 bytes (fixtures of a few KB), no `kind: "unstructured"` stub, a route with no structured form answering its text alone, a published schema on every answer; the full exception is keyed by route and view.
- **Compact reads of a source showed Claude a stub instead of the source** (2026-12-17, measured in the bench's direct replay: about 385 compact answers): `HandlerGet` and `HandlerSystem` answered every route outside the structured migration (a function module's, an include's or a program's source, `search_source`, `transports` and the rest) with the structuredContent `{"answer":{"kind":"unstructured","operation":"…"}}` beside the text, and Claude Code hands the model the structuredContent in place of the text — so the model never saw the source. Such a route now answers its text alone, with no structuredContent. Since MCP requires a tool that declares an output schema to send structured content on every success, `HandlerGet` and `HandlerSystem` declare no output schema any more (a compact contract is built only when every served route has a structured form); their structured routes (`TABLE`/`CLASS` `source`, `metadata`, `size`, `PACKAGE.contents`, `node_structure`, `where_used`, `search_object`) still carry the direct read's structured content with `operation`, and their background and batch acknowledgments are their text alone. `HandlerGetPartial` keeps its schema. Core was not affected. Migration: [MIGRATION-26.6.md](docs/MIGRATION-26.6.md#structured-answers-follow-detail-changed).
- **`UseProfile` failed from a narrow start profile and left the server half switched** (2026-12-16, measured in the bench with Claude, Codex and agy): a server started with a profile listing no prompt with a completable argument (a custom profile of the guide tools alone, or of `ListResources` alone) answered every switch with the MCP SDK's "Cannot register capabilities after connecting to transport" — the switch registered the profile's prompts, and the SDK declares `completions` with the first such prompt, which it refuses once connected — and the tools it had removed stayed removed (`FindTool` then answered "Tool FindTool not found"). Where a switch may list a prompt, the `completions` capability is now declared at the start, whatever the start profile, with the SDK's `completion/complete` handler that answers it. A switch is all or nothing: where any part of it fails, the tools and prompts served before the call are served again, nothing is announced, and `UseProfile` answers a tool error in fixed words (`the switch to tool profile "<name>" failed; the tools and prompts served are unchanged`). On every set, stdio and Streamable HTTP.

- **Streamable HTTP: a 2026-07-28 notification without a body claim is no longer refused** (2026-12-16): a notification whose body claims no protocol version takes the era of its `MCP-Protocol-Version` header (the spec defines no header rule for a notification; a request stays decided by its body, as every 2026-07-28 request claims its version), so agy's `notifications/roots/list_changed` (the `2026-07-28` header, no `_meta` claim) is accepted `202` instead of being taken for legacy and answered `400` "Unsupported protocol version". A body claim stays the source of truth: one naming another version is refused as before.

- **`subscriptions/listen` was `-32601`** (2026-12-16, found by the `spike/use-profile` probe): the 2026-07-28 era answered it as a method not implemented (stdio `-32601`, Streamable HTTP `404`), so a client of that era — Claude Code's default — never heard of a list change and never re-read its tools. It is served now (Added).
- **`server/discover` stated `listChanged` where no change could be delivered** (2026-12-16): it advertised `tools.listChanged: true` while the shim dropped every server notification on that era. On stdio the change now travels on the listen stream; on Streamable HTTP `listChanged` is stated for tools and prompts only where `UseProfile` is served (the only list change, delivered on a long session's listen), and never for resources.
- **The instructions name no run, library or scripts guide where the model is served no run tool** (2026-12-16, owner: never a route or a tool for something switched off; found in matrix 2): a server whose model is not served `RunScript` (compact `HandlerScriptRun`) — denied, outside an allow list or a profile, or no owner of script runs — said "RunScript runs a script by its URI …" and pointed to `mcp-abap://library/analytics`, the library catalogs and `mcp-abap://guide/scripts`, and models read them into `resource_not_available`. The instructions now follow what is served: `instructionsFor(setKind, providers, scope)` and `ResourceProvider.instructionLines(setKind, scope)` take an `InstructionScope` (`scriptRuns`, and a `startPage` the work starts from), `BaseMcpServer` its `instructionScope` option (default: a run where it has a `scriptRunOwner`), and `StdioServer` / `StreamableHttpServer` state it from their registry's access decision (`modelRunServed`) and their `startPage` option.
- **Analytics lists no longer follow the order lane reads end in** (2026-12-16): `corpus`, `development` and `impact` listed some gaps (a package or request not read; in `corpus` also an enhancement unread, an object's enhancements unread, a BAdI class not read) and the requests' entries in the order their reads over the session keys ended, so a run with several keys could list them otherwise than a run with one (measured on the fixture: compact `corpus` from a root with SQL); each is now listed in its items' order.
- **A scripts prompt is listed only where the model reads what the run stored** (2026-12-15, owner: nothing switched off is shown): every text that launches a run — the catalog's scripts prompts and the seven per-script prompts — ends with lib's read paragraph, which names `ListResources` and `ReadResource`; with either denied or script-only it told the model to call a tool it lacks. Such a prompt now requires both for the model (the catalog's `READS_STORED` links). Found by the prompt catalog's cross-product test (`promptCatalogMatrix.test.ts`: every set × narrowing × system kind × library × nesting depth × session keys × client × transport, through a server instance each — what it lists, `prompts/get` not found for every other catalog name, and every tool, value, library and guide URI a text names served to its caller). See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#the-prompt-catalog).
- **`protocol` has its row in the YAML reference** (2026-12-15): `docs/configuration/YAML_CONFIG.md` lists the YAML key `protocol` (`auto` / `legacy`) beside `--protocol` and `MCP_PROTOCOL`; a test now checks that every YAML key lib's config entry exports has its row there.
- **The chain step of a use case names its set's run tool alone** (2026-12-15): `explain-report`, `change-impact` and `document-development` beside the library wrote `mcp.call('RunScript', …)` and "(compact: `HandlerScriptRun`)" on every set; core now names `RunScript`, compact `HandlerScriptRun`, so a text names only the tools its server lists.
- **`structuredContent` follows `detail` like the text does** (2026-12-15, owner): at `detail: terse` a tool's structured answer is `{ answer: { kind: 'answer', detail: 'terse', data: { text } } }` — the terse text exactly as the text content carries it, nothing more —; the typed reading only at `medium` and `full`, `raw` as before. Before, the structured channel carried the full typed reading at every level, and Claude Code shows the model `structuredContent` instead of the text, so `detail` saved nothing there. Decided in one place (`structureAt`, `src/lib/structuredAnswers/projection.ts`) for `GetWhereUsed`, `GetPackageContents`, `SearchObject`, `GetNodeStructureLow` and `GetObjectOutline` and their compact routes (`HandlerSystem` `where_used` / `search_object`, `HandlerGet` PACKAGE `contents` / `node_structure`); every output schema offering terse takes the terse arm, so the SDK and clients validate every level. `terseFollowsDetail.test.ts` walks every served tool and compact route that takes `detail` and publishes a schema. Measured on premise (2026-12-15), where-used of a standard data element with a large list: terse text 3.51 MB, structured 72.2 MB before, 4.05 MB after (the same text, JSON-escaped); full unchanged (text 52.3 MB, structured 111.2 MB). A script reading typed `data` asks `detail: 'medium'` or `'full'`.

- **The run tools' library section states only what each script does** (2026-12-15, owner): `RunScript` and `RunScripts` (compact `HandlerScriptRun`, `HandlerScriptRuns`) list the library scripts from their headers, and those headers' text carried negations the description rules refuse (`descriptionsFunctional.test.ts`, core and core-ro). The text now states what each script does: `excerpt` reads "from the stored resources alone", `read-version-history` "reads an object's version history from SAP's version directory", the args `packages`, `transports` and `namespace` belong to the mode `with a scope` (`impact`) and `with root and a scope` (`corpus`) — the scope standing in for `development` —, and two answer fields are renamed: `unread` (was `not_read`; `corpus`, `classes`) and `absent` (was `not_found`; `read-class-enhancement`). The library is unreleased, so no released answer changes.

- **`@mcp-abap-adt/adt-code-analyzer` 0.2.1** (2026-12-15): the outline and the scripts that read it take the analyzer's fixes — an include of a function group or a program is owned by its group or program, and a `FUNCTION` assignment is no longer read as the start of a function module.

- **The workaround scripts store a broad read unit by unit** (2026-12-14, owner): each workaround script (core and compact) stored its whole result as one resource, so a broad read failed whole at the store's bound of one resource — `read-job-logs` `name: 'SAP*'` for one day (about 17,000 jobs, on premise) was refused `resource_too_large`, with no partial result and no hint. Each now stores every unit of its result as a resource of its own — a job with its log, an application log, a document, an object's field catalog, a request's keys, a text, the version list and each code read — and an index resource listing each unit (`of`, `unit`, `holds`, `uri`); the answer names the index in `resources` (in halves, each listing its `first` to `last` unit, when the store refuses it whole), with `counts` and `stored`. A unit the store refuses alone is named in `refused` with the store's words (its bound is the server operator's, `--resource-max-mb`), and the other units are stored. No size limit of ours. Measured on premise, core and compact: 17,344 jobs in about 43 s, each its own resource, the index one resource of 3.8 MB, the helper class deleted. See [Guides and the script library](docs/user-guide/GUIDES_AND_LIBRARY.md#workaround).
- **Compact `HandlerGet` names an object by `object_name`, and a type with no source reads its metadata when no part is given** (2026-12-14, owner): `object_name` was taken only by the address parts, so `{ object_type: 'PACKAGE', object_name, part: 'metadata' }` was refused `package_name is required` — and so was every other type (`class_name is required`, measured), while the write, lock and delete tools name an object by `object_name`. Now `object_name` names the object read in place of the type's own name argument (`package_name`, `class_name`, …; both given naming different objects is refused before any request). And a call naming no part read `source`, which a package, a domain, a data element, a function group and a table type do not have (`part=source is not available`): it now reads the object itself — its source, or for those five its metadata, the read their own route makes (`GetPackage` for a package; `contents` stays a part of its own, a different read). `part: 'source'` on those five is still refused, naming their parts; batch eligibility reads an absent part the same way, and the batch sentence of `HandlerGet`'s metadata entry says so (`absent reads as metadata for PACKAGE, DOMAIN, DATA_ELEMENT, FUNCTION_GROUP, TABLE_TYPE`; [Batch mode](docs/user-guide/BATCH_MODE.md), [Handlers management](docs/user-guide/HANDLERS_MANAGEMENT.md) no longer call `source` the default). Measured on premise: a package by `object_name` with no part and with `part: 'metadata'`, a domain by `object_name`.
- **A class run answers its console output as the class wrote it** (2026-12-14): `RuntimeRunClass`, compact `HandlerProfileRun` (plain or under a profiler id) and a run under the debugger answered every `&` as `&amp;` — ABAP `&&` came back as `&amp;&amp;`. SAP sends the output of `POST /sap/bc/adt/oo/classrun/{name}` as `text/plain` with each `&` written `&amp;` and nothing else escaped (`<`, `>`, `"`, `'` arrive as written; a written `&amp;` arrives as `&amp;amp;`; measured on premise, raw body); the server's reading of the run now decodes each `&amp;` once. The workaround scripts no longer decode it themselves, and `read-class-enhancement.js` and `read-version-history.js`, which did not, now get `&&` as written.
- **`CompositeHandlersRegistry.registerTool(server, entry)` refuses a tool the registry's access decision narrowed.** Under a deny or script-only list that takes a value, an action, a row or a code out of a tool (`HandlerGet.CLASS`), registering it from any entry but the registry's own throws `registerTool cannot register "<tool>": the registry's access restrictions narrow this tool, and a restricted tool cannot be re-registered from its original entry` (`REGISTER_TOOL_RESTRICTED_WORDS`), and nothing is registered: the original entry would bring the value back. Every other entry registers as given, its call included. **Migrating:** register a narrowed tool from the registry's own entry (`registry.getHandlerGroups()`).
- **Each `HandlerExporter.createRegistry()` holds its own copy of the groups.** A group one registry added reached `getHandlerEntries()`, `registerOnServer()` and every later registry, and stayed there after its removal.
- **A value an access list hides leaves the tool's search text too (#483).** Before, a narrowed compact tool's search text dropped only the words the search table tied to a value: the object types on the `object_type` / `target_type` tools and `HandlerSystem`'s actions. Now every compact tool narrowed by value drops the keywords and the part of its semantic sentence that name a hidden value, denied or script-only: `HandlerGetData.sql` takes `SQL`, `SELECT`, `query` and "run an ABAP SQL SELECT" out, `HandlerAbapGit.push` takes `push`, `commit` and `export`, and the same holds for the batch, session, lock and debugger actions ([ACCESS_RESTRICTIONS.md](docs/user-guide/ACCESS_RESTRICTIONS.md), [TOOL_SEARCH.md](docs/user-guide/TOOL_SEARCH.md)).
  - `tools/tool-search.json` groups the words of HandlerGetData, HandlerAbapGit, HandlerAbapGitGet, HandlerBatch, HandlerDebugBatch, HandlerSession, HandlerDebugSession, HandlerDebugStep, HandlerDebugBreakpoints, HandlerDebugMaintain and HandlerLock under their values. The semantic sentences of all eleven are reworded so that each value's part can leave, HandlerAbapGitGet's among them ("…run logs and the modified objects."); no keyword is added or removed. Two are rewritten around their own items: HandlerDebugStep ("In the program stopped in the debugger: step through it or select a stack frame." — `step` and "step through it" belong to the operations that step, "select a stack frame" to `setStackPosition` alone) and HandlerDebugSession ("cancel an AMDP debuggee" is `deleteDebuggee`'s own item and "stop listening for a debuggee" is `stopListener`'s, and "end it" is left to the operations that end the session). HandlerUpdatePartial's `large class` is grouped under `CLASS`, so it leaves with it.
  - A keyword the table groups under several values leaves only when all of them are hidden, as a semantic item naming several already did.
  - The abapGit words of an action one system type does not serve follow the declared type, as the object types do: on premise, `HandlerAbapGit` lists no `branch info` and `HandlerAbapGitGet` no `modified objects`, `error log` or run logs; on ABAP cloud, `HandlerAbapGit` no `switch branch`.
  - A narrowed tool's definition names the values left as its `members` (the fixed batch, session and debugger tools; `HandlerGetData`'s modes `sql` and `table`), and `listedTool` on a stated variant falls back to the definition's own `members`.
  - **Migrating:** `HandlerLock`'s `variants.*.members` (compact-modify) now hold its actions `lock` and `unlock` after its object types. An embedder that read them as object types now gets `lock` and `unlock` there too: filter `LOCK_ACTIONS` out of the listed members (that keeps the access narrowing; `COMPACT_LOCK[variant]` is the unrestricted full set of object types, not the narrowed one). compact-modify ships in the same release as the server that reads it.

## [26.5.14] - 2026-12-10

### Changed

- **Two rules move from source scans to the compiler.**
  - **Out-of-flow debugger tools never read the call's connection.** The tools that run on their own debugger connection take an `OutOfFlowContext`, which has no `connection` and no `recordedFrom`, in the type and on the object. They are registered through `defineOutOfFlowTool`. `defineTool` refuses their names, and a test checks that every listed tool is registered out of the flow. This replaces the `debuggerOwnConnection` scan.
  - **The connection factory takes only a credential from an approved producer.** `createAbapConnection` and the connection records take a `SourcedCredential`. It is made only by `credentialFromSapConfig`, `credentialFromHeaders`, `credentialFromDestination` and the held credential. The connection is handed the same provider object as before. The type guarantees the producer, not which destination a credential belongs to: that stays the caller's. Importing `@mcp-abap-adt/auth-providers` outside the credential sources is refused by Biome. This replaces the `providerSources` scan.
  - **Kept as a scan:** `noDerivationFromAuthorization`. A brand cannot hold its rule, because the system kind is stated from strings.
- **Two guards of settled moves are removed:** `abapGit/hostAgnostic` and `packages/coreModulesOutOfLib`.
- **Migrating:**
  - **`ResolvedConnection.credential`** (`@mcp-abap-adt/lib/embeddable`) is now a `SourcedCredential`.
    - A `ConnectionSource` of your own answers `credential: credentialFromDestination(provider)`.
    - Code that read it as a provider reads `.provider`.
  - **The debugger helpers** (`@mcp-abap-adt/lib/debugger`):
    - `requireDebugger` and `debugBatchRecorder` take an `OutOfFlowContext`: pass `outOfFlowContext(context)`.
    - The other helpers take a `ContextWithoutConnection`, which a `HandlerContext` still satisfies.
  - **`defineTool`:**
    - It has a third generic, defaulted to `string`. Two explicit generics still compile.
    - A listed debugger name is refused. A definition widened to a plain `ToolDefinition` is not refused, because the shipped definitions are `as const`.
  - **New exports:**
    - `defineOutOfFlowTool` and `definedOutOfFlow`;
    - `OutOfFlowContext`, `ContextWithoutConnection`, `outOfFlowContext` and `outOfFlowHandler`;
    - `SourcedCredential` and `credentialFromDestination`.
  - See "Migrating (after 26.5.13)" in `src/embeddable/docs/ARCHITECTURE.md`.

## [26.5.13] - 2026-12-10

### Fixed

- **Resources: a scope contract, the scopes the store's own** (#474).
  - **The problem.** The resource contract fixed the scopes (`session`, `global`, `operator`) and their meaning, and `WriteResource` could not choose one. An embedder with other scopes, for example a user's own resources that outlive the session, could only report `session` or `global`, and either was untrue.
  - **The contract.** `IResourceStore` may offer `scopes` (`ResourceScopeInfo`: `name`, `description`, `kinds`).
    - `ResourceInput.scope?` names the scope asked for. Where a resource goes without one is the store's decision.
    - `ResourceReference.scope` is a string: the scope the write actually got.
    - A store may refuse a write in a scope with `ResourceRefused` (`{ refused: 'scope', scope }`). The caller gets `resource_scope_refused` in fixed words; the store's reason is never stated.
  - **The library only shows and passes.** `WriteResource` shows the offered scopes as an optional `scope` argument: the enum of their names, each with its description. It passes `scope` to the store as given.
    - It routes nothing and parses no URI. Access, URI shape and defaults are the store's.
    - A store that offers no scopes gets no `scope` argument.
    - A malformed `scopes` set (duplicate or empty name, an unknown kind) refuses building the server, in fixed words.
  - **The tool words describe the contract, not one store.** `WriteResource`'s `kind`, `ListResources` and `DiscardResource` no longer state our servers' routing. Each scope's description carries it.
  - **Our servers' store** (`standaloneResourceStore`) offers `session`, and `global` where `MCP_RESOURCE_DIR` is set. Without `scope` it routes by kind as before. A named scope is honoured, and a kind it does not take is refused. The operator script catalog stays read-only.
  - **Migrating.**
    - **A store implementation on the old contract** compiles unchanged, because `scopes` is optional.
    - **Code that reads the contract** may need two changes:
      - It assigns `ResourceReference.scope` to the closed `ResourceScope`. That field is now a `string`, so the code takes a `string` or checks the value itself.
      - It reads `maxMegabytes` after `'refused' in` a write answer. It must first tell `refused === 'too-large'` from `refused === 'scope'`.
    - `RESOURCE_SCOPES` and `ResourceScope` stay exported, deprecated, as the names our servers use.
    - See "Migrating (patch)" in `src/embeddable/docs/ARCHITECTURE.md`.

### Changed

- **The library loads `@abaplint/core` only when a free SQL query is first parsed for its table lists** (#470).
  - Importing the library, its handlers or a tool set no longer loads its ~1,650 modules, which was about half of what a tool set loaded.
  - `sqlTablesOf` now returns a promise.

## [26.5.12] - 2026-12-09

### Fixed

- **Tool metadata on the public `@mcp-abap-adt/lib/handlers` entry point** (#465).
  - **The problem.** A consumer that describes the tools to a model (arguments and answer shape) had to `require` internal `dist/` paths.
  - **What it now imports, typed:**
    - **`listedTool(definition, environment)` and `ListedTool`.** These apply the same rule as registration. They tell whether a tool is served on a system type, and with which description and schemas. They cover `available_in`, `variants` and the served projection.
    - **The step answer types:** `StepError`, `StepResponse` and `StepSuccess`.
    - **`ToolDefinition.listing` (`ToolListing`).**
      - It states what a tool's terse answer writes, as plain frozen data, and `listedTool` passes it on.
      - It is given for every tool whose terse answer is a listing, and for every compact tool that routes to one.
      - It holds one mode per argument value that changes the answer.
  - **How a mode is selected.** `when` selectors on the call's arguments pick the mode:
    - `equals`, with the `default` an omitted argument holds;
    - `stated`, for a non-empty list or a non-blank string;
    - `given`.
  - **What a mode describes:**
    - its `#` head lines;
    - its lists, with their columns, including when a conditional column is written;
    - the header policy and fixed headings;
    - groups and tree-ness;
    - parts, their opening heads, and parts by kind;
    - a recursive list, stated as `repeat`.
  - **What it leaves unchanged:** `tools/list` output, tool descriptions and generated documents.
  - **Declared is written, by construction.**
    - A handler writes its listing only from the branded declaration its own tool's `listing` carries.
    - Its head labels, opening heads and part kinds are typed by that declaration, so a mismatch fails `tsc`.
    - Which mode a call's values select is covered by tests.
    - How to write a listing: `src/lib/handlers/README.md`.
- **Script runs: each run's embedder tools and dispatcher are bound at its start** (#466).
  - **The new answer.** `IEmbedderScriptTools.list(caller, { signal })` now answers the run's reach, `EmbedderScriptRunTools`: `{ tools, call(name, args, { signal }) }`.
    - It is asked inside the starting call.
    - Every embedder call of that run goes through that run's `call`.
  - **What it gives.** Callers with different rights on one exporter each reach only their own tools, under their own policy, with no state kept per run.
  - **Migration.**
    - The object-level `call`, and `caller` on it, are gone. An embedder on the old contract moves its `call` into `list`'s answer.
    - An answer of the tools alone, or one with no callable `call`, refuses the start with `script_tools_unavailable`.
  - **Unchanged.** `RunScript`'s read-only scope still depends only on whether `embedderTools` is given.
- **GetEnhancements with `include_nested` answers an error when listing the includes fails.** It no longer answers a partial result marked successful (`partial_result`), at any detail level.
- **SearchSource terse with no match writes the columns of the `answer` level asked.**
  - `objects` gives `include	hits`.
  - `snippets` gives `include	line	snippet`.
  - Before, every level wrote the columns of `lines`.

### Changed

- **`compactReadRouterMap` is read-only** (`@mcp-abap-adt/compact-readonly-entries/routes`).
  - It is read-only by type and frozen at runtime, so HandlerGet's dispatch and its `listing` always describe the shipped routes.
  - A consumer that replaced entries must wrap HandlerGet instead.
  - The exported route functions keep their types.
  - The routes that carry their tool's definition are exported beside them: `compactSourceEntries`, `includePartRoute`, `typeGroupPartRoute`, `mainProgramsRoute`, `transportRoute` and `tableTypeRoute`.

## [26.5.11] - 2026-12-09

### Fixed

- **Listing answers count distinct objects themselves** (#462). "How many objects use X, per
  type" was left to the consumer, which counted rows or guessed identity from names: on a
  where-used of one function module a model counted 2 Web Dynpro controllers instead of 21,
  because twenty components each hold a `COMPONENTCONTROLLER`. `GetWhereUsed`, `SearchObject`
  and `GetPackageContents` (and their compact routes) now count in code, an object told apart
  by its `uri` alone:
  - `totals` gains `objects`, `unidentified` (result records without a `uri`, never counted as
    objects), `by_type` (per ADT type: `objects`, `usage_rows`, `unidentified`) and `untyped`
    (the same for records with no type, absent when there is none); the groups add up to the
    top-level counts. A failed read counts nothing; outlines and node listings are unchanged.
  - The terse text carries the same numbers, computed by the same counting function: `# objects`,
    `# unidentified`, one `# by_type TYPE …` line per type and `# untyped …`.
  - **Text readers:** `SearchObject` and `GetPackageContents` terse text now opens with these
    `#` lines before the column header, and a search that found nothing answers them instead of
    an empty text. A reader skips `#` lines before the header (the in-repo readers do).

## [26.5.10] - 2026-12-09

### Fixed

- **A script value with an object member holding `undefined` no longer fails the run** (#460).
  Ordinary JavaScript such as `return { total: answer.totals?.sap, isError: res.isError }` ended
  the run `failed` (`$.isError is undefined, which JSON cannot represent`) although the computed
  data was correct, and each refusal cost the model a full turn to rewrite the script. Such a
  member is now left out, as `JSON.stringify` leaves it out, in the script's result, in
  `mcp.call` arguments (an optional argument is simply not passed) and in `console.log` JSON.
  `undefined` as an array element, a function, a symbol, a `bigint`, `NaN`, `±Infinity` and a
  cycle are still errors naming their path.

## [26.5.9] - 2026-12-08

### Fixed

- **Structured answers for composing tools** (#458). Scripts had to parse TSV
  headings and JSON text to recover identities, usage rows and source targets;
  grouping nodes and SAP reference counts could be mistaken for distinct objects.
  Embedders now discover public Zod output schemas, and direct calls and scripts
  receive optional typed `structuredContent` alongside unchanged legacy `content`.
  MCP delivery is opt-in with `--structured-content`, `MCP_STRUCTURED_CONTENT` or
  YAML `structured-content` (default false: neither output schemas nor structured
  results over MCP; on delivers both). The eight covered tools are `GetWhereUsed`,
  `GetPackageContents`, `SearchObject`, `GetObjectsByType`, `GetTable`, `GetClass`,
  `GetObjectOutline` and `GetSourcePart`. Their compact equivalents are
  `HandlerSystem` search_object/where_used, `HandlerGet` TABLE/CLASS
  source/metadata/size, PACKAGE contents and node_structure (shared with
  `GetNodeStructureLow`), and `HandlerGetPartial` targets/kinds/parts/index.
  Records carry returned ADT codes, owning identity and separate result/container
  counts; source targets retain exact refs, ranges and whole-include hashes.
  Compact results identify their dispatched operation; other successful mixed
  routes explicitly report `kind: unstructured`. Background and recorded results
  retain their associated data. Schemas follow the served variant and access
  restrictions. Existing content, error semantics and SAP reads are unchanged.

## [26.5.8] - 2026-12-08

### Fixed

- **The model saves a script that may run again and runs it by its uri** (#455). The model sent a
  program inline to `RunScript` (compact `HandlerScriptRun`) again for every rerun or variant,
  carrying its whole text through the context each time: saving it was possible only through
  `WriteResource` with `kind: script`, and no description said so.
  - **`WriteScript`** (new, the same name in the full and compact sets, beside the resource tools):
    `{ script }` saves a QuickJS script and answers its reference (`uri`, `kind: script`, `scope`,
    `mime_type`, `bytes`) — a resource of kind `script` in the same store, scope as
    `WriteResource` gives it. Listed where the resource tools are (a resource store), callable from
    a script, `read-only` in the access policy (it changes nothing in SAP and opens no SAP
    connection); over Streamable HTTP it needs a long session, like `WriteResource`.
  - `RunScript` / `HandlerScriptRun` say, where the resource tools are available, that a program
    that may run again is better saved once as a script and run by its uri as `script_uri`, `args`
    carrying what changes; `script_uri` names where its uri comes from (`WriteScript`, a resource of
    kind script, an operator script); `WriteResource`'s `kind` says a script runs by its uri.
  - **Access lists:** a list naming the resource tools one by one does not name `WriteScript`. A
    deny list that names `WriteResource` to keep scripts off the server must add `WriteScript` (or
    a prefix such as `Write*`); under `default-action: deny`, an allow list (exact names only)
    admits it only once it names `WriteScript`.
  - Docs: `SCRIPT_RUNS.md`, `ACCESS_RESTRICTIONS.md`, `HANDLERS_MANAGEMENT.md`, `PORTABLE.md`,
    the README and the embedder's guide; the tool pages regenerated.

- **The start line no longer calls a denied resource tool unmatched.** A `--deny-actions` entry
  naming a resource tool (`WriteResource`, `WriteScript`, `ReadResource`, `ListResources`,
  `DiscardResource`, or a prefix reaching only them) was denied as configured, but the start line
  said `matching nothing here: …`: the server attaches the resource tools beside the tool set, and
  the check read the set alone. Each launcher now states whether it serves them (it holds a script
  owner with its resource store) and the check reads them too. The HTTP and SSE launchers create
  that owner before the start line, so a refused resource directory stops the start before it.

- **`GetObjectOutline`'s search sentence promises visibility and source lines only where SAP gives
  them** — a class's and an interface's components; a program's and a function group's outline
  names its components without them (`_meta["mcp-abap-adt/search"]`).

### Removed

- **The tool-retrieval ranking checks** (#457): the CI job `meaning-vectors`, `npm run
  test:retrieval` and `toolRetrieval.test.ts`, with their query sets, baselines and harness. They
  ranked the texts with chosen embedding models and a chosen BM25 on queries written here; how a
  client searches is the client's, and tuning to them bent the texts away from what the tools do.
  The checks of the texts themselves stay (the description rules and the search table).
  `docs/user-guide/TOOL_SEARCH.md` no longer prescribes how to build an index.

## [26.5.7] - 2026-12-08

### Fixed

- **An embedder can turn the idle bound off** (#453). `BaseMcpServer` took
  `stateIdleMinutes: NO_IDLE_BOUND` (no idle timer: held state ends only through its stop tool,
  `dispose()` / `shutdownState()`, or the system), but `EmbeddableMcpServer` declared the option
  as a number, so `NO_IDLE_BOUND` was a type error and an embedder that keeps an instance as long
  as a session of its own lost the instance's read envelopes and lock handles after 30 idle
  minutes, while its injected connection — and the SAP lock on it — stayed open. The option is now
  `StateIdleBound | undefined`, passed as given; absent, the 30-minute bound stays. `NO_IDLE_BOUND`
  and `StateIdleBound` are exported from the embeddable entry.

## [26.5.6] - 2026-12-07

### Fixed

- **An embedder can serve the long session over a transport of its own** (#451).
  `BaseMcpServer` took `stateHandleArgument` (every tool declares an optional `state_handle`)
  and `longSession` (`SessionOpen` / `SessionClose`), but `EmbeddableMcpServer` neither declared
  nor passed them, so only the `http` transport's own instances could use them
  (`stateHandleArgument: true` was a TS2353 error), while the embedder's guide described them.
  `EmbeddableMcpServer` now takes both and passes them as given (absent: nothing changes), and
  gains `useRequestHandle(carried)`: the host calls it before each request, `true` when the
  request carried a `state_handle` (header or argument), as the `http` transport's pool does —
  a state-creating call is then admitted inside the open session, and refused
  `long_session_required` without a handle. `LongSession` and `HeldLocks` are exported from the
  embeddable entry. Routing a call to the instance that holds its session stays the host's; the
  embedder's guide (`src/embeddable/docs/ARCHITECTURE.md`) says what the host does.

## [26.5.5] - 2026-12-07

### Fixed

- **The table lists also check a free SQL query** (`GetSqlQuery`, compact `HandlerGetData`'s
  `sql_query`) (#443). While `denied-tables` or `allowed-tables` is configured, the query is
  parsed with `@abaplint/core` (new dependency) and every table it reads — `FROM`, joins,
  subqueries, `WITH` bodies, `UNION` branches, CDS view names alike — is checked: one denied
  table, or one outside the allowed list, refuses the whole query `table_not_allowed`, before
  anything is sent. A query that does not parse as one `SELECT` / `WITH` in the data-preview
  shape (no `INTO`, no period), names no table, has a dynamic source, reads through an
  association path or carries a `USING` client addition (`USING CLIENTS IN T000` reads `T000`)
  is refused the same way (`CLIENT SPECIFIED` is not); a comment and a lone carriage return (a line
  break, as the ADT client sends it) are read as SAP reads them. The same check runs on every path: an MCP call,
  the compact tool, a script's `mcp.call`, `HandlerExporter`. `HandlerGetData` given both
  `sql_query` and `object_name` runs the query, so the query's tables are checked and the unread
  `object_name` no longer is (before, it refused a call for a name it never read). With no table list nothing is
  parsed and nothing changes. Before, the query was not analysed, so the lists could be
  bypassed by stating the same read as SQL, and the only control was denying the action.

## [26.5.4] - 2026-12-07

### Fixed

- **`HandlerExporter` hands out the abapGit tools when asked** (`includeAbapGit: true`, or
  `'reads'` for the read tools alone; off unless stated), on every path of its own:
  `getHandlerEntries()`, `getToolNames()`, `registerOnServer` and a script run's calls (#440).
  Each call goes through the server's abapGit admission (`admitAbapGitCall`) before the handler
  runs:
  - the denied compact actions;
  - the import refusal under `abapGitRestrictions`;
  - the package;
  - availability by discovery;
  - the package's access check;
  - the remote's endpoint.

  A tool `registerOnServer` registered gets the SDK's validation first, as on any plain
  `McpServer`: an undeclared argument is stripped there, not refused. The exporter takes `abapGitEndpoints` (the entries of an endpoints file as objects, checked at
  construction: `ApprovedEndpointError` names the entry, never a value; a remote the request
  context carries comes first, as at `EmbeddableMcpServer`) and `abapGitRestrictions`.
  In a script run, the strategy's `admit` still decides first. A `createRegistry()` registry
  handed to a server is admitted by that server, once, with its endpoints. Before, the exporter
  handed out no abapGit tool, so a host that composes its tools from the exporter, script runs
  included, could not reach abapGit at all
  ([HANDLER_EXPORTER](docs/architecture/HANDLER_EXPORTER.md),
  [AUTHENTICATION](docs/user-guide/AUTHENTICATION.md#abapgit-remotes-approved-endpoints)).
- **`RunScript` and compact `HandlerScriptRun` take `args`**: a JSON object the program reads as
  the global `args` (`{}` when absent), with `script` or `script_uri`, on the server and the
  exporter alike (#441). Before, a stored script (`script_uri`) could take no input, so a script
  meant to run with other values had to be written again for each. `args` is checked by the JSON
  rule and listed as an open object; like the script, it is not kept in the run's record, and no
  size limit is set ([SCRIPT_RUNS](docs/user-guide/SCRIPT_RUNS.md#the-script)).

## [26.5.3] - 2026-12-06

### Fixed

- **`EmbeddableMcpServer` takes the approved git endpoints of its instance** (`abapGitEndpoints`):
  the entries of an endpoints file as objects (`url`, `user`, `token`, `aliases`), checked when the
  instance is created — an entry that cannot be an endpoint throws `ApprovedEndpointError`, naming
  the entry, never a value. A call whose remote is one of them, or one of its aliases, goes to SAP
  with that credential; any other goes without one. One list per instance: give each user an
  instance with theirs. Before, an embedder serving the abapGit tools (`AbapGitHandlersGroup` in its
  registry) could hand them no credential — the option was `BaseMcpServer`'s alone, and the
  `x-abapgit-*` headers are read only by the server's own transports — so every call went without
  one: a remote the git host serves only with a credential (a private repository; a push, as hosts
  commonly require) could not be reached. `ApprovedEndpointConfig`,
  `ApprovedEndpointError` and `AbapGitRestrictionSignal` are exported from
  `@mcp-abap-adt/lib/embeddable`. `HandlerExporter` still hands out no abapGit tool
  ([HANDLER_EXPORTER](docs/architecture/HANDLER_EXPORTER.md),
  [AUTHENTICATION](docs/user-guide/AUTHENTICATION.md#abapgit-remotes-approved-endpoints)).

## [26.5.2] - 2026-12-06

### Fixed

- **`HandlerExporter` serves the resource tools when the script-run owner has a resource store**
  (`scriptRuns.owner.resources`), as a server instance does. `getHandlerEntries()` hands out and
  `registerOnServer()` registers `ReadResource`, `WriteResource`, `ListResources` and
  `DiscardResource` (denied actions apply), each call bound to the long session that entry list or
  server began; a registered one asks no connection provider. Where `ReadResource` is served,
  `RunScript` takes `script_uri` (a `script` resource; another kind is refused
  `resource_kind_mismatch`), and a script's resource calls reach the store under its run's session.
  Before, the exporter counted the store in its session registry but served none of it: no resource
  tools, `script_uri` refused `resource_not_available`, and a script's resource call answered
  `<tool> is not a tool of this channel; nothing was sent`, as the tools were not in the run's map. A server given `createRegistry()` already added the tools itself
  and is unchanged; without a store nothing changes.

## [26.5.1] - 2026-12-06

A patch that fixes 26.5.0's design of server state, and **breaks the contract in places, by the
owner's decision**: every piece of state a caller creates now lives in a long session, belongs to
it and ends with it. What a consumer on 26.5.0 changes: [Migration to 26.5.1](docs/MIGRATION-26.5.md).

### Changed (breaking)

- **The long session, on every transport.** On stdio the process, on SSE the client's SSE session,
  over Streamable HTTP the session `SessionOpen` (compact `HandlerSession` `open`) opens. Each has a
  session key of its own (128 random bits, never shown, never reused); a new session inherits
  nothing.
- **Over Streamable HTTP, state needs a long session.** A call that would create state — a lock,
  a debugger start, batch mode, a read envelope, `WriteResource`, a script run, `background: true`
  — without a `state_handle` is refused `long_session_required`, nothing sent. The implicit held
  state is gone; a long read without a session runs in the call. stdio and SSE calls are unchanged.
- **Ownership is the long session, not the SAP user.** Script runs, background runs, session
  resources and read envelopes are their session's; two sessions of one technical user see nothing
  of each other's. A session's end stops its runs and discards its session resources and run
  answers. The read envelopes' credential-header digest is gone, and `--batch-open-envelopes` counts
  per long session.
- **16 runs means 16 executing at once**, per long session and store; a kept answer counts nothing
  ("16 runs are executing in this session; wait for one to end or stop one").
- **Resources.** No TTL and no process totals (1,024 resources, 64 MiB) any more. Answers carry
  `scope` (`session`, `global`, `operator`). With `MCP_RESOURCE_DIR` set, scripts and checkpoints
  are global: every caller who can reach the server reads, lists and discards them — 26.5.0's
  records included. `MCP_RESOURCE_DIR` is recommended for stdio or a single-user container only. A
  record on disk is opened only as a regular file of the store's subdirectories, never through a
  link, and read no further than the largest record the store writes; the directory is created
  `0700` and checked at start. A 26.5.0 record an embedder wrote with a `mime_type` over 127 code
  units is not available.
- **Store contracts keyed by session.** `IResourceStore`, `IScriptRuns` and `IBackgroundRuns` take
  a `SessionKey` and have `endSession(key)`; `IResourceStore` has `list` and `discard`.
  `ResourceOwner`, `ScriptRunOwnerKey`, `BackgroundRunCaller` and `DEFAULT_READ_BUFFER_MB` are
  removed; `SCRIPT_RUNS_PER_OWNER` and `BACKGROUND_RUNS_PER_CALLER` become
  `SCRIPT_RUNS_PER_SESSION` and `BACKGROUND_RUNS_PER_SESSION`; `scriptRunPrincipal` is deprecated
  and not read. `HandlerExporter`: each `registerOnServer(server)` and `getHandlerEntries()` call is
  one long session, ended by the server's close or `exporter.endSession(…)`.
- **`RuntimeRunClass` no longer searches for its trace.** `max_trace_attempts`,
  `trace_retry_delay_ms` and `trace_lookup_uris` are gone; with `profile` the answer carries
  `profiler_id` and `object_name` (the class name padded with `=` to 30 characters, then `CP`,
  measured on an on-premise system on 2026-12-06: the new trace carries that name), and the trace is read with
  `RuntimeListProfilerTraceFiles`.
- **A `406` to a request other than `GET` / `HEAD` is not resent** (SAP has usually run the write);
  a `415`, and a `406` to a read, are resent once as before, and the corrected pair is kept in every
  case. The method is read from the failure (adt-clients 49.1.1, which also puts
  `request: { method, url }` on a batch part's refusal).
- **The read buffer has no default bound**: without `--read-buffer-mb` it keeps what it reads and
  drops nothing (26.5.0: 64 MB per instance).

### Added

- **`ListResources` and `DiscardResource`** (full and compact sets, `read-only` in the policy).
- **`--resource-max-mb`** (`MCP_RESOURCE_MAX_MB`, YAML `resources.max-mb`): the bound of one
  resource, default 4 MiB, at least 4; a larger write is refused `resource_too_large`.
- **Embedders:** `LiveSessionKeys`, `SessionKey`, `sessionStoresOf`, `HandlerEntry.createsState`,
  `HandlerExporter.endSession`, `scriptRuns.keys`; refusal codes `long_session_required` and
  `state_unavailable`.

### Fixed

- **A write answered `406` could run twice**: it was resent with the corrected headers. It is now
  the call's answer.
- **A resource never expires on the server's clock**, and one owner can no longer fill a process
  total that refuses every other owner's write.
- The access-restriction guide describes how an allowlist narrows a compact tool's forms.

### Dependencies

- `@mcp-abap-adt/adt-clients` `^49.1.1`: every failure carries its request.

## [26.5.0] - 2026-12-05

### Added

- **Resources for script runs.** `WriteResource` and `ReadResource` are available to clients
  and scripts in the full, compact and read-only servers. Use a resource URI to pass temporary
  data or reuse saved results across requests. Resource access follows the tool policy and
  the caller's ownership.
- **Run scripts by URI.** `RunScript` and `HandlerScriptRun` accept `script_uri` as an
  alternative to inline `script`. Set `MCP_RESOURCE_DIR` to persist saved scripts and
  checkpoints, or set `MCP_SCRIPT_DIR` to run JavaScript files provided by the server operator.
- **Resource store contract for embedders.** Implement the `IResourceStore` interface from
  `@mcp-abap-adt/lib/resources` to provide storage for an embedded server.

See [Script Runs](docs/user-guide/SCRIPT_RUNS.md) for examples and storage limits.

## [26.4.1] - 2026-12-04

### Fixed

- **Tool access restrictions can keep a small set of tools or actions open.** An exact
  `--allow-actions` rule takes precedence over `--deny-actions`, which also accepts `*` to deny
  the whole catalog. An allowlist denies unmatched actions unless `--default-action=allow`
  is set. Apply the same settings through environment variables or the YAML `restrictions`
  block. A deny-only configuration retains its default of allowing unmatched actions.
- Apply the effective policy to direct calls, script calls and generated background tools.
  Compact tools expose the arguments and forms left available by the policy. The lock action
  and prompts that acquire a lock require permission to release it on the same type.
  Read-only binaries, SAP authorization and the package, request and table restrictions still apply.

See [Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md) for full and compact examples.

## [26.4.0] - 2026-12-04

A minor: the data tools send an SQL statement's line breaks as CRLF by default, and the consumer
can choose LF for a destination. No tool, argument or refusal code of 26.3.0 changes; a
configuration without the new setting behaves as before except for the line break (see Fixed).

### Added

- **`--sql-line-break=crlf|lf`** (`SAP_SQL_LINE_BREAK`, YAML `sql-line-break`; an embedder's
  `sqlLineBreak` on `EmbeddableMcpServer`, `BaseMcpServer` and `HandlerExporter`): how
  `GetSqlQuery`, `GetTableContents` and compact `HandlerGetData` send every line break of an SQL
  statement — the caller's and the 255-column wrap's — passed to adt-clients' `getSqlQuery` as
  `lineBreak`. The destination's setting, decided by whoever configures the server, never a tool
  argument; stdio also reads `SAP_SQL_LINE_BREAK` from the destination's `.env`, below the process
  environment, as `SAP_SYSTEM_TYPE`. Not given: nothing is passed and adt-clients sends CRLF. A value
  other than `crlf` or `lf` stops the start. `lf` is never needed on a system that treats CR, LF and
  CRLF alike.

### Fixed

- **#363: SAP_BASIS 751 ended a multi-line statement's line only at CRLF.** A statement broken with
  LF — the caller's line breaks, or the ones the server inserts to keep each line within 255
  characters — was one line there, refused as longer than 255 characters. Every line break now goes
  out as CRLF by default (adt-clients 49.1.0), which every release reads; measured on a newer
  on-premise release, which takes both.

### Changed

- `@mcp-abap-adt/adt-clients` ^49.1.0, `@mcp-abap-adt/adt-strategies` ^0.30.3 and
  `@mcp-abap-adt/interfaces-adt` ^34.3.0 (`SqlLineBreak`, `IGetSqlQueryParams.lineBreak`).

## [26.3.0] - 2026-12-04

A minor: script runs on every channel an embedder serves, and the embedder's own tools reachable
from a script. An application embedding the library gets `RunScript`, `GetScriptRun` and
`StopScript` from the exporter on `getHandlerEntries()`, `registerOnServer()` and a server given
`createRegistry()`, by one option, with a strategy that decides what a script may call. No tool,
argument or refusal code of 26.2.0 changes, and no existing refusal's words; the launchers and every
shipped set are untouched. The portable build still serves no script run.

### Added

- **`HandlerExporterOptions.scriptRuns`** — `{ owner, tools, freshConnection? }`. Given,
  `getHandlerEntries()` hands out `RunScript`, `StopScript` and `GetScriptRun`, `registerOnServer()`
  registers them and `createRegistry()` carries the configuration, so a server given that registry
  serves them with this owner and strategy; absent, no path carries a script tool, as before.
  `RunScript` is `[read-only]` when every tool of the path is read-only and the strategy offers no
  embedder tools. `deniedActions` apply to the three as to any tool. Runs on these paths are bound to
  no session (no `session_closed`): they end by their result, `StopScript` or the host's
  `owner.killAll()`, which the host calls at shutdown. A SAP session ending is not a run's end.
- **The contract `IScriptTools` and `defaultScriptTools()`** (`@mcp-abap-adt/lib/embeddable`) — `admit(call, { signal })` per call of a library tool, `embedderTools`
  optional; `ScriptCaller`, `ScriptToolCall`, `ScriptToolVerdict`, `IEmbedderScriptTools`,
  `EmbedderScriptTool`, `ScriptToolAnswer`. A strategy only narrows: it is never asked for a tool the
  library excludes, and `allowed` lifts no schema, access or kind check. `defaultScriptTools()`
  admits every call that reaches it.
- **The embedder's own tools on every path.** A script calls a tool the embedder lists
  (`list(caller)` once at the run's start) with `mcp.call(name, args)`; the embedder runs it, checks
  its arguments and answers its errors as `isError`; a throw is answered in fixed words. This also
  lifts 26.2.0's limit that no script reaches a registry's own tools on a server, for a strategy that
  lists them. Its answer is checked at run time and only recognised text fields are kept.
- New refusals before a run is reserved: `script_tool_name_conflict`, `script_tools_unavailable`; on
  the exporter paths `fresh_connection_unavailable` has its own words; a new failed-start step,
  `script_context_unavailable`. A script's call refused by the strategy or not in the channel's map
  is an `isError` result with fixed words.
- On the exporter paths the caller and owner are read from the starting call's connection, with no
  stated-system fallback; one technical SAP user is one owner of runs per system and client; the
  library checks only 26.2.0's first-connection SAP user, and the factory's connections authenticating
  as the caller is the embedder's documented obligation.

### Changed

Two intended changes on 26.2.0 paths, which hold for every wrapped entry of the exporter; where
nothing is aborted no answer changes:

- **A wrapped entry's package reader follows the request signal in scope** instead of one that never
  aborts.
- **A wrapped entry checks the request signal right before its handler.** An entry called inside an
  aborted request scope now ends `The request was cancelled.` before its handler, where 26.2.0 ran it.

### Deprecated

- **`EmbeddableMcpServer`'s `scriptRuns` option (`EmbedderScriptRuns`)** keeps working as in 26.2.0
  (no strategy asked, no embedder tools). Migration: give `{ owner, tools: defaultScriptTools() }`
  (or your strategy) to `HandlerExporter({ …, scriptRuns })`, hand the server
  `exporter.createRegistry()`, and drop `scriptRuns` from the server's options; `tools: 'full' |
  'compact'` and `scope` are no longer stated. `scriptRunPrincipal` is not deprecated. An embedder
  passing both gets the registry's owner and strategy, the option is not read, and one `warn` line
  says so at construction.

## [26.2.0] - 2026-12-04

A minor: script runs. A model writes a JavaScript program and hands it to one tool; the server
runs it in a process of its own, and the program calls the session's tools by name, so loops,
conditions and the processing of answers leave the conversation. Every set lists three tools
more; no existing tool, argument or answer changes. One package is new,
`@mcp-abap-adt/script-runs` — nineteen packages now.

**Upgrade note (deny lists).** The new tool names are not in any deny list written before this
release, except through a prefix (`Run*` denies `RunScript`, `Get*` `GetScriptRun`). A script
reaches only what the deny lists left, so no entry is needed to keep a denied tool denied; a list
meant to keep programs the model writes off a server adds `RunScript` (compact
`HandlerScriptRun`).

### Added

- **Script runs** — `RunScript`, `GetScriptRun`, `StopScript`; compact `HandlerScriptRun`,
  `HandlerScriptGet`, `HandlerScriptStop`. In every set — full, compact and their `-ro` sets —
  on every transport, on premise and cloud. `GetScriptRun` and `StopScript` are `[read-only]`
  everywhere, `RunScript` in the `-ro` sets, where its program reaches only their read tools.
  - `RunScript { script }` runs the text as the body of an async function and answers
    `{ handle, state, started_at, error? }` once the run has its own SAP connection and its
    process is ready: `running`, `stopped` (a stop came during the start), or `failed` with the
    step (`fresh_connection_unavailable`, `script_runner_unavailable`, `script_owner_mismatch`).
    Refused with nothing kept: `script_owner_unknown`, `script_runs_unavailable`,
    `script_run_limit`, the shutdown.
  - In the program, `mcp.call(name, args)` calls a tool of the session and resolves to its MCP
    result as it is (`isError` included; it never rejects for one); calls run one at a time, in
    order. `console.log` writes the run's `log`; `return` gives its `result`. Nothing else:
    no `require` / `import`, timers, files, network, processes or environment.
  - Not callable from a script: the long-session and leftover-session tools, batch mode, the
    read envelopes, the debugger and its batch, the background-run tools and the script tools;
    `state_handle` and `background` are refused on every call. A listed long tool
    (`GetWhereUsed`, `SearchSource`, …) runs in the call and answers its result, its schema the
    one the session registered — an object-level rule of it included. Every other call goes
    through the admission a model's call goes through: the same deny lists, access lists,
    abapGit restrictions and refusals.
  - One JSON rule for the arguments and the result: what JSON cannot represent as it is
    (`undefined` in an object or array, a function, a symbol, a `bigint`, `NaN`, `±Infinity`, a
    cycle) is an error naming its path, never dropped. The guest's stack is about 1 MB, a too
    deep recursion its own catchable `InternalError`.
  - `GetScriptRun { handle }` answers `state` (`starting`, `running`, `finished`, `failed`,
    `stopped`), `stopped_by`, `started_at`, `ended_at`, `result`, `error`, `calls`, `log`, and
    `cleanup_failures` / `store_failure` when those happened; without a handle, the caller's
    runs. `StopScript { handle }` kills a running run's process and logs its sessions off, or
    discards an ended run.
  - **Whose run:** the system, the client and the SAP user the connection authenticates as
    (SAP's `systeminformation` user), never a stated responsible; another user's handle reads as
    an unknown one; 16 runs per user, starting, running and kept. Sessions of one technical SAP
    user share its runs.
  - **No timeout, step or memory limit.** A run ends when its script ends, when it is stopped,
    when the session that started it closes (SSE, an embedder's transport close; a Streamable
    HTTP eviction does not end it), or at the shutdown, which kills every script process — on
    stdio the client's close is the end of stdin, which starts the shutdown (`host_shutdown`). A server that dies unexpectedly leaves no script process behind on Linux and macOS;
    on Windows that is best effort.
  - **Node 22.13 or later** runs scripts (the child runs under `--permission`). The servers still
    run on Node 22; on 22.0–22.12 they list no script tool and say so once on stderr.
  - **No script runs in a portable build**: one executable carries no runner file and no QuickJS
    module on disk, so it lists no script tool and says so once on stderr at start.
  - The user guide: [Script runs](docs/user-guide/SCRIPT_RUNS.md).
- **`@mcp-abap-adt/script-runs`** (new package, Apache-2.0): the runner — QuickJS in one worker
  thread of a child process forked with `--permission`, `--allow-worker`, a read grant of its own
  packages, an empty environment and only the IPC channel —, its launch, `InMemoryScriptRuns`
  and `scriptRunOwner()`. Every server package depends on it; `engines` `>=22.0.0`, like the
  servers: the package installs on Node 22, and scripts run on Node 22.13 or later
  (`scriptRunsSupported()`). Published
  after `@mcp-abap-adt/lib` and `background-runs-memory`, before `server-runtime`.
- **Embedding.** `EmbeddableMcpServer` takes `scriptRuns: { owner, tools: 'full' | 'compact',
  scope: 'all' | 'reads' }` — one `ScriptRunOwner` per process (script-runs' `scriptRunOwner()`),
  shared by every instance — and `scriptRunPrincipal`, the principal a run's owner is for that
  session (without it, `RunScript` is refused `script_owner_unknown`). `tools` and `scope` state
  which script-run tools are added beside a registry that carries none; a registry that carries
  them is served as it is. A run opens its own connection from `freshConnection`, which must
  authenticate as the injected connection's SAP user. The process's shutdown is the host's:
  `owner.killAll()`, or `installShutdownSequence({ scriptRuns })` / `logOffAtOnce(owner)` of
  `@mcp-abap-adt/lib/state`. A registry's own tools (registered without a `HandlerEntry`) are not
  callable from a script. lib exports `IScriptRuns`, `ScriptRunOwner` and the runner's contract
  from `@mcp-abap-adt/lib/embeddable`; `HandlerEntry` takes `scriptExcluded`, the reason a tool
  is not callable from a script. See
  [Script runs: the owner](src/embeddable/docs/ARCHITECTURE.md#script-runs-the-owner-2620).
- **Embedder migration:** a server that overrode `readFailure` overrides `failureReader()` now, so
  a script's calls read failures its way too; an override of `readFailure` alone does not reach
  them.

### Dependencies

- `@mcp-abap-adt/script-runs` (new) depends on `quickjs-emscripten-core` and
  `@jitl/quickjs-wasmfile-release-sync`, both pinned exactly at `0.32.0`.
- The launchers and `server-runtime` take `@mcp-abap-adt/script-runs` `^26.2.0` beside their other
  siblings. No other third-party dependency is added or changed.

## [26.1.2] - 2026-12-03

A patch: a check that never ran is answered as a failure. Reported in #351.

### Fixed

- **A `Check*` tool answers a check that did not run with `isError: true`.** When SAP answers a
  check run's report `notProcessed` — the object does not exist, or (for a metadata extension)
  the version asked for is not there — the check never ran, and the tool answered it as a
  success, `isError: false`, with only `ran: false` inside. It is now a failure: `isError: true`,
  SAP's status text as the message (for example "Error while reading the object … from the
  database"), `origin: "refusal"`. A check that ran is unchanged: its findings, messages of type
  `E` included, are its answer, `isError: false`, with `ran: true` and `messages`. This covers
  every check tool — `CheckClass`, `CheckInterface`, `CheckProgram`, `CheckFunctionGroup`,
  `CheckFunctionModule`, `CheckTable`, `CheckStructure`, `CheckTableType`, `CheckDomain`,
  `CheckDataElement`, `CheckDdl`, `CheckBehaviorDefinition`, `CheckMetadataExtension`,
  `CheckPackage` — and the compact `HandlerCheckRun`. The abapGit checks are not check runs and
  are unchanged. The verdict is adt-strategies' `analyseCheckRun` (0.30.2), beside
  `analyseException` as before.
  **Migrating:** a caller that read `ran: false` from a successful answer reads `isError` and the
  message instead.

### Dependencies

- `@mcp-abap-adt/adt-strategies` ^0.30.2 (was ^0.30.1): `analyseCheckRun`.

## [26.1.1] - 2026-12-03

### Fixed

- **Partial update hunk numbering made explicit.** In two runs through an
  embedding host, a model sent the include's line numbers in a part diff,
  leading to three refusals before it numbered the hunk within the part.
  The schemas of `UpdateSourcePart` and `HandlerUpdatePartial`, the user
  guide and the `hunk_outside` / `hunk_mismatch` refusals now make the
  distinction explicit: with `relative_to: "part"`, line 1 is
  `first_line` and a three-line part uses `@@ -1,3 +1,3 @@`; the
  include's line numbers go in `first_line` and `last_line`. With
  `relative_to: "include"`, line 1 is the include's first line. No change
  to how the server applies a diff.
- `GetObjectsByType` refuses non-numeric `node_id` values before sending a request and
  explains that an empty SAP response cannot confirm whether the requested node exists.

### Changed

- **Shorter partial-source tool definitions.** Reduced the descriptions and
  JSON input schemas of `GetObjectOutline`, `GetSourcePart` and
  `UpdateSourcePart`, keeping the call guidance and every validation rule.
  Measured as tool description plus compact JSON Schema (characters, on
  premise, before server-added transport and read-envelope metadata):
  `GetObjectOutline` 2,383 to 1,383 (334 + 2,049 to 98 + 1,285),
  `GetSourcePart` 2,947 to 1,857 (348 + 2,599 to 107 + 1,750), and
  `UpdateSourcePart` 3,147 to 1,913 (450 + 2,697 to 196 + 1,717).
  Shared detail, read-version and read-envelope wording is shorter across
  their consumers, including the compact partial-source tools. The part
  diff example and the distinction between part and include line numbering
  remain explicit; accepted arguments and tool behavior are unchanged.

## [26.1.0] - 2026-12-02

A minor: source code is changed in parts. A model that read a part of a large object sends a
unified diff of it, and the server writes the include whole under the object's lock. No existing
tool, argument or answer changes; the full binaries list one tool more (`UpdateSourcePart`), the
compact write binaries one more (`HandlerUpdatePartial`), and `HandlerLock` takes one more
`object_type` (`FUNCTION_INCLUDE`). No dependency changes.

**Upgrade note (deny lists).** The new tools inherit the write denials a deny list already holds
(see "Access restrictions" below): a list that denies `UpdateClass`, `UpdateInclude`, … or
`HandlerUpdate.<TYPE>` keeps those objects closed through the partial update. One new value is
not covered by any existing entry: `HandlerLock.FUNCTION_INCLUDE` is a new lock type, and no
`HandlerLock.<TYPE>` denial written before this release closes it — a list that denies lock
types one by one must add `HandlerLock.FUNCTION_INCLUDE` to keep function includes unlockable.

### Added

- **`UpdateSourcePart`** (every full write set, on premise and cloud; never in a `-ro` set):
  changes part of the source of a class (its main source or a local include), an interface, a
  function group's include, a function module, and on premise a program or a program include
  (ABAP Cloud has no program to write, so there `object_type` offers `CLAS/OC`, `INTF/OI`,
  `FUGR/F`, `FUGR/FF`). It takes what `GetSourcePart` answered — `object_type`, `object_name`,
  `function_group`, `include`, `source_hash` — plus `version` (the base, default `active`),
  `edits`, `transport_request` and `activate` (default `false`). Each edit is a unified diff
  (hunks only), either `{ relative_to: "part", first_line, last_line, diff }` — the part's lines
  as read, its hunks numbered within the part (line 1 is `first_line`) and confined to the part — or
  `{ relative_to: "include", diff }`. One call locks the object (a class for its local includes;
  a program include, a function include and a function module as themselves), reads the include
  past the read buffer, compares the hash, applies every hunk at the lines it names (nothing
  searched for or guessed), writes the include once, reads it back and unlocks; with
  `activate: true` it runs the check the object's `Update<Type>` runs before an activating
  write, on the merged text, and activates after the unlock as that tool does. The answer, beside
  the write's projection, gives `include`, each edit's new `first_line` / `last_line` in call
  order (a part edit the whole part as written, an include edit its first changed place to its
  last, an emptied edit the empty range where its lines stood), and `source_hash`. Runs outside
  batch mode and read envelopes; refused on a stated legacy system (`not_served_on_legacy`).
  [Changing a part](docs/user-guide/SOURCE_PARTS.md#changing-a-part); design
  `docs/architecture/SOURCE_PARTS.md` §7.
- **Compact `HandlerUpdatePartial`** (every compact write set; never in a compact `-ro` set):
  the same edits under the lock the model holds — `HandlerLock`, `HandlerUpdatePartial` with
  that `lock_handle`, `HandlerLock` `action: unlock`, then `HandlerActivate` when wanted. It never
  locks, unlocks, checks or activates by itself. Each object is written under its own type:
  `CLASS` its main source and local includes, `INTERFACE`, `PROGRAM` its main source alone,
  `INCLUDE` a program include, `FUNCTION_GROUP` its function includes alone, `FUNCTION_MODULE`
  (with `function_group_name`); a program's include sent as `PROGRAM`, or a module sent as
  `FUNCTION_GROUP`, is `include_not_member`. `PROGRAM` and `INCLUDE` on premise only.
- **`HandlerLock` locks and unlocks a function group's include: `object_type`
  `FUNCTION_INCLUDE`** (on premise and cloud), `object_name` the include alone and
  `function_group_name` its group (required; a `|` in either is refused) — the function include's own lock, the
  one `UpdateFunctionInclude` takes. It exists for `HandlerUpdatePartial`'s write of a function
  group's include; no other compact tool takes it.
- **How a partial update behaves** (both tools):
  - **The base.** `version: "active"` (the default) is what a part read gives by default: the
    server reads the active and the inactive text, and an inactive version that differs — another
    user's change, or one's own not yet activated — is refused `inactive_version`, nothing written.
    `version: "inactive"` changes one's own unactivated change: its base is the `source_hash` the
    previous call answered.
  - **The hash alone decides.** `source_hash` must equal the hash of the base as SAP holds it,
    else `source_changed` with the current hash (read the part again); no `etag` is compared.
  - **The answer's `source_hash` is of the include read back after the write**, at the inactive
    version, not of the text sent: the next change chains on it with `version: "inactive"` and no
    read between.
  - **After a successful write the call reports the write.** A failed read back answers success
    with the edits' lines, no `source_hash`, `read_back: "failed"` and SAP's answer; a function
    module's failed check after the write answers success with `check: "failed"` and SAP's
    answer; a failed activation is answered as the object's `Update<Type>` answers it, with the
    edits' lines and `source_hash` beside it. A credential failure (`401`) after the write still
    answers a failure, and the outcome is unknown: read the part again before the next change (a
    change SAP normalises away — only a final line end or trailing blanks — leaves the hash
    unchanged, so the hash cannot tell whether it was written).
  - **The diff's rules.** Hunks only (a `---` / `+++` header is `diff_malformed`); counts required
    and checked; hunks ascend and do not overlap; `\ No newline at end of file` only in the last
    hunk of an include edit, where `git diff` puts it. A part edit's hunks stay inside the part
    (`hunk_outside` even when the text outside would match). Edits of one call do not overlap
    (`edits_overlap`): no shared line or addition point, no addition inside another edit's range,
    the include's end owned by the hunk that touches its last line (another hunk of the same edit
    adding there is `hunks_overlap`), no hunk across a part's edge. A marker is not needed: SAP
    stores every include without a final line end, and only a marker that contradicts the
    include is `hunk_mismatch`.
    Every context and removed line must equal the source (`hunk_mismatch`, naming the line and the
    expected text). Each untouched line keeps its own line end; added lines take their
    neighbours'.
  - **What SAP keeps (measured on premise and on ABAP Cloud, 2026-12-02).** SAP stores every
    source with CRLF after every line but the last, no trailing blank and no final line end,
    whatever was sent; activation changes nothing further. So a change that only adds a final line
    end or trailing blanks is written, and SAP does not keep it. A `GetObjectOutline` `ref`
    belongs to the version it was read at: after a change that moved lines, an older `ref` answers
    `start_mismatch` (read the outline again).
  - **Access restrictions.** As every `Update<Type>`, only `transport_request` is checked against
    the allowed requests; no package is checked. In compact, a `HandlerUpdate` denial — the whole
    tool or one type — closes `HandlerUpdatePartial` for the same type, and a denial of
    `LOCAL_TYPES`, `LOCAL_DEFINITIONS`, `LOCAL_MACROS`, `LOCAL_TEST_CLASS`,
    `BEHAVIOR_IMPLEMENTATION`, `UNIT_TEST` or `CDS_UNIT_TEST` closes its `CLASS`. In the full sets an
    `Update<Type>` denial closes the includes that tool writes, and only those: `UpdateClass` a
    class's main source, `UpdateLocalTypes` / `UpdateLocalDefinitions` / `UpdateLocalMacros` /
    `UpdateLocalTestClass` the matching local include, `UpdateInterface` an interface,
    `UpdateProgram` a program's main source, `UpdateInclude` a program include (under `PROG/P` or
    `PROG/I`), `UpdateFunctionInclude` a function group's include, `UpdateFunctionModule` a
    function module (under `FUGR/F` or `FUGR/FF`); coarsely, where the link cannot tell the
    object's kind, `UpdateBehaviorImplementation` a class's implementations include,
    `UpdateUnitTest` / `UpdateCdsUnitTest` a class's testclasses include, `UpdateProgramUnitTest`
    a program include, `UpdateFunctionGroupUnitTest` a function include, each of any object; a
    prefix (`UpdateLocal*`) closes every row it
    names. A closed include is refused per call before any request (`include_denied`, naming the
    denied `tool`); a variant with every row closed drops out of `available_in`, and with every
    row closed on both `UpdateSourcePart` is left out
    ([ACCESS_RESTRICTIONS.md](docs/user-guide/ACCESS_RESTRICTIONS.md)).
  - **Tool counts.** On premise, stdio / Streamable HTTP / SSE: core 288 / 288 / 286, compact
    41 / 40 / 39; on cloud, stdio: core 276, compact 41 (without the data tools;
    [HANDLERS_MANAGEMENT.md](docs/user-guide/HANDLERS_MANAGEMENT.md)). The read-only binaries are
    unchanged.

### Fixed

- **A function module's or function include's lock name is `GROUP|MEMBER` exactly.** The lock
  and the unlock (compact `HandlerLock` `FUNCTION_MODULE` / `FUNCTION_INCLUDE`) refuse a name
  with more than two `|`-separated parts or a blank part before any request; before, the parts
  after the second were dropped and the call went out for a name nobody gave.

## [26.0.3] - 2026-12-02

A fix for embedders: the read buffer belongs to the long session, not to one `EmbeddableMcpServer`
instance. No tool, tool parameter or server option changes; the binaries (stdio, SSE, Streamable
HTTP) are unchanged.

### Fixed

- **An embedder's read buffer now serves the whole long session.** An embedder builds an
  `EmbeddableMcpServer` per request with that request's connection, so one long session is many
  short-lived instances. 26.0.1 scoped the buffer by the instance itself: each instance kept what
  it read and threw it away with the request, so a long session never read through what it had
  fetched — and every class read still sent its extra metadata request. `EmbeddableMcpServer`'s
  `readBuffer` now takes the session's scope from the embedder (`ReadBufferScope`, now exported
  from `@mcp-abap-adt/lib/embeddable` with `ReadBufferScopeKey`): one `InstanceReadBuffer` the
  embedder keeps per long session, `buffer.scope(<session key>)` handed to every instance of that
  session. Each call reads through it over its own HTTP connection, so instances on different
  connections share what the session kept. A session belongs to one SAP user; its scope is never
  handed to another user's instances. A host calling handlers from `HandlerExporter` puts the same
  scope in `HandlerContext.readBuffer`. See
  [The read buffer](docs/architecture/HANDLER_EXPORTER.md#the-read-buffer).
- **Absent `readBuffer`: no buffer.** An instance no longer makes its own 64 MB buffer it could
  not reuse; without a scope every read is whole, as in 26.0.0.
- **Removed: `EmbeddableMcpServer`'s `readBufferOnlyWhileHolding` (26.0.2) and `readBuffer:
  InstanceReadBuffer | false`.** Both followed the per-instance buffer this release corrects:
  26.0.2's option only let an instance buffer while it held state, and a host that builds an
  instance per request gains nothing from an instance's own buffer — the session's scope
  replaces both. An embedder passing either now passes the session's scope, or nothing. The Streamable HTTP pool
  keeps its own per-instance buffer for kept instances, unchanged.

## [26.0.2] - 2026-12-02

A patch for embedders: an embedder can now ask for the read buffer the way the Streamable HTTP
pool uses it. No tool, tool parameter or server option changes.

### Added

- **`EmbeddableMcpServer`'s `readBufferOnlyWhileHolding` option** (default `false`). With `true`,
  a call reads through the instance's read buffer only while the instance already holds state at
  the call's start (a long session, held locks, an open batch or the answers it kept, an open envelope, a taken debugger); any other call reads
  whole and sends no class metadata request, as in 26.0.0. It is for a host whose instance lasts
  one request unless it holds state — the Streamable HTTP pool has done this since 26.0.1, but an
  embedder could only turn the buffer on or off (`readBuffer: false`). A host that keeps its
  instances between calls leaves it unset. See
  [The read buffer](docs/architecture/HANDLER_EXPORTER.md#the-read-buffer).

## [26.0.1] - 2026-12-02

A patch: the partial reads no longer download what SAP has not changed, the descriptions lead a
model asking for an object's structure to the read that gives it, and a stdio start names a
session SAP did not open. No tool is added or removed, no tool parameter changes (two descriptions
are reworded, below; the server gains `--read-buffer` and `--read-buffer-mb`), and the partial
reads answer as before.

### Fixed

- **A partial read asks SAP what changed instead of downloading the whole include again.** A model
  reads a large object in parts — the outline, one method, another — and each part read
  downloaded its whole include again, and each outline view of a class the whole outline (a
  class's outline is often larger than its source). Each server instance now keeps what the
  partial reads (`GetSourcePart`, `GetObjectOutline`, compact `HandlerGetPartial`) fetched: every
  source on its own `ETag` — a program, an include, an interface, a function group and its
  includes, a function module, a class's local includes — and a class's own source and its
  outline on the class metadata's `ETag` (adt-clients 49.0.1's conditional read). The next read
  sends `If-None-Match`; a kept text is returned only when SAP answers `304 Not Modified` on that
  read; a `200` with an `ETag` replaces it, a `200` without one keeps nothing, and a failure is
  answered as it came and drops the entry. A class whose metadata SAP does not answer (a `404` for
  a class that is gone, any other failure) drops its entries and is read whole, so it answers
  exactly as without the buffer — the source's or the outline's own answer, never the metadata
  request's. Nothing is used
  by age or on trust; the answers' shape, words, `etag` and `source_hash` are unchanged. Every
  other outline (a program's, an include's, a function group's, an interface's) and every whole
  read (`HandlerGet`, the `Get<Type>` tools) read whole, as before.
  - **Whose and where:** one buffer per instance, never shared — stdio one per process, SSE one
    per connection's instance, Streamable HTTP one per pooled instance. Over Streamable HTTP the
    buffer serves kept instances only: a call reads through it when its instance already holds
    state at the call's start (a long session, a call routed by its `state_handle` to a kept
    instance); a call without one gets a one-request instance and reads whole, exactly as in
    26.0.0, with no class metadata request. The buffer belongs to the instance, and every call of
    the instance reads the same kept texts — a kept HTTP instance (a long session), an SSE stream,
    the stdio process, an embedder's instance — so inside a long session a renewed password or
    token changes nothing. Only the call's own HTTP
    connection reads through it: RFC, ADT batch envelopes, batch mode and read envelopes read
    whole.
  - **The options:** `--read-buffer` (`MCP_READ_BUFFER`, YAML `read-buffer.enabled`; default
    `true`, `false` reads every partial read whole) and `--read-buffer-mb=<megabytes>`
    (`MCP_READ_BUFFER_MB`, YAML `read-buffer.mb`; a whole number from 1, default `64`; the
    entries used longest ago are dropped first; refused beside `--read-buffer=false`, naming
    both), in every binary. The bound is each instance's: N instances (SSE connections, kept HTTP
    instances) hold up to N times it. No timer and no expiry: the buffer ends with its instance and never
    keeps one alive. An embedder passes `readBuffer` to `EmbeddableMcpServer`
    (`new InstanceReadBuffer({ maxMegabytes })` from `@mcp-abap-adt/lib/embeddable`, one buffer
    per instance, never passed to another; absent, the instance makes its own with
    `DEFAULT_READ_BUFFER_MB`; `false`, none). See
    [CLI options: Read Buffer](docs/user-guide/CLI_OPTIONS.md#read-buffer) and
    [Architecture](docs/architecture/ARCHITECTURE.md#transport-servers).
- **A stdio start that SAP accepted without opening a session names it.** When the logon is
  accepted but no ABAP session is opened (the connection's `ADT_NOT_CONNECTED`), the start said
  only the error's class, `Error`. It now says: `Destination "<destination>" could not be connected
  at start: SAP accepted the logon but opened no ABAP session (ADT_NOT_CONNECTED). A system opens
  a limited number of sessions per user.` No message of the error reaches the words.

### Changed

- **The descriptions name the structure each read gives.** A model asking for an object's
  structure was led to compact `HandlerGet`'s `object_structure`, which reads the repository tree
  (and which SAP refuses for classes and interfaces), while `HandlerGetPartial` called the code's
  structure an outline. `HandlerGetPartial`'s outline half of each type now names it: a class's
  interfaces, attributes, methods, events, types, macros and local classes; an interface's
  types, attributes, methods and events; a program's includes, data, types, forms, events, local
  classes, macros and screens; the program or function group an include belongs to; a function
  group's function modules, includes, data, forms, dialog modules and screens.
  `HandlerGet`'s `object_structure` part names the repository tree of an object, such as a CDS
  view. "The structure of …" no longer gets a DDIC structure's type code (`TABL`) after it. The
  tool pages are regenerated.
- **Dependencies:** `@mcp-abap-adt/adt-clients` `^49.0.1` (the conditional read on every reader the
  partial reads use, and on a class's metadata), `@mcp-abap-adt/adt-strategies` `^0.30.1`,
  `@mcp-abap-adt/connection` `^25.2.2` (a `304` admitted as an answer when asked),
  `@mcp-abap-adt/interfaces-adt` `^34.2.1` (`ifNoneMatch`, `notModified`) and
  `@mcp-abap-adt/interfaces-adt-connection` `^5.3.1` (`admitNotModified`) — in `@mcp-abap-adt/lib`,
  `server-runtime` (connection and the two interfaces) and `compact-modify` (`interfaces-adt`).
- **`cross-spawn` 7.1.2 in the lockfile** (nested under `@modelcontextprotocol/sdk`, whose range is
  `^7.0.5`): closes GHSA-ghv9-86vm-4v8m (7.0.0–7.0.6). The server never reaches the affected code —
  only the SDK's `StdioClientTransport` spawns through cross-spawn, and the server uses
  `StdioServerTransport` — and an install from npm already resolves 7.1.2. No user action.
- **`fast-xml-parser` `^5.12.1`** (was `^5.12.0`): closes GHSA-7cfw-w2rf-f3jc — quadratic time in
  `XMLValidator`'s attribute scanner (≤5.12.0). The server validates XML with it (its own XML
  reader, and adt-clients / adt-strategies on SAP's answers), so a large crafted document could
  hold a call for long; the lockfile resolves 5.12.1 for all three.

## [26.0.0] - 2026-12-01

A major (the owner's decision): compact keeps one way to each read, so the
outline and the source parts leave `HandlerGet` for `HandlerGetPartial` (see
**Breaking** and [MIGRATION-26.0](docs/MIGRATION-26.0.md)).

### Added

- Compact `HandlerGetPartial` browses ABAP source structure and reads selected
  elements. It provides a compact summary, a filterable and pageable index,
  and the same full outline and source parts as Core. Access restrictions on
  `HandlerGet`'s object types carry over to it.

### Changed

- `GetTextElements` states per system type what it reads: on premise a
  program's or function group's text symbols, selection texts and headings,
  on ABAP Cloud a function group's or SAP-delivered program's, and a class's
  text symbols on both.
- `UpdateTextElements` on ABAP Cloud names function groups and classes only,
  in its description and search words: writing a delivered program's text
  elements is refused there (measured on ABAP Cloud: the lock answers `403`,
  EU 519 `S_DEVELOP`).

### Breaking

- Compact `HandlerGet` no longer takes `part: "outline"` or
  `part: "source_part"`, nor their arguments `targets`, `view`,
  `element_types`, `element_name` and `parent`. Read an object's outline and
  its elements with `HandlerGetPartial`. `start_line` and `end_line` stay: on
  `part: "source"` they answer a range of the whole source, as before
  ([MIGRATION-26.0](docs/MIGRATION-26.0.md)).

## [25.0.0] - 2026-11-30

A major, by the owner's decision, for the required counts and the removed answer fields; the rest is reads. Source code is read in parts (an object's size, its outline with each piece's
interface, one element at a time with `GetSourcePart`); type groups are served; the ABAP keyword
documentation of the connected system is read; the core binaries gather independent reads into
read envelopes; the read-only binaries serve every read `mcp-abap-adt` serves; and three reads are
served on ABAP Cloud too. The server chooses no limit of its own any more: every count, depth and
parallelism is the consumer's or SAP's — this changes defaults, removes answer fields and makes
two arguments required (see **Breaking** and **Migration** below,
[MIGRATION-25.0](docs/MIGRATION-25.0.md)). On `@mcp-abap-adt/adt-clients` 49,
`@mcp-abap-adt/adt-strategies` 0.30, `@mcp-abap-adt/interfaces-adt` 34.2 and
`@mcp-abap-adt/adt-code-analyzer` 0.1.1.

**Legacy (SAP_BASIS 7.40):** verified by unit tests in this release; its live run is owed (the
owner's decision: the legacy system was unavailable).

### Added

- **Source code read in parts** (#401; [SOURCE_PARTS.md](docs/user-guide/SOURCE_PARTS.md), design `docs/architecture/SOURCE_PARTS.md`). Reads only in 25.0.0; the partial update is the next minor's. On a stated legacy system (SAP_BASIS 7.40, not measured) every one of these reads is refused before any request (`not_served_on_legacy`), as the compact sub-resources are; the schemas stay shared with on premise.
  - **`part: "size"` on every source read** (`GetClass`, the four local-include reads — which gain `part`, `source` | `size` —, `GetInterface`, `GetProgram`, `GetInclude`, `GetFunctionModule`, `GetFunctionInclude`, `GetDdl`, `GetBehaviorDefinition`, `GetBehaviorImplementation`, `GetServiceDefinition`, `GetMetadataExtension`, `GetTable`, `GetStructure`): the source's ADT address, `version`, `bytes`, `lines`, `source_hash` (SHA-256 hex of the text as received) and the `etag` SAP sent, no text, from the whole read's own requests. SAP gives no size without the body (measured on premise, 2026-11-29), so it saves the model's context, not SAP's work. `start_line` / `end_line` with it is `range_with_size`, before any request. A call without `part` answers and sends exactly what it did (pinned, `tests/fixtures/source-parts/whole-reads.json`).
  - **`GetObjectOutline`: `PROG/I` and two views.** An include's outline (a program include answers its main program's, a function group's include the group's). `view: "kinds"` answers each element type with its count and each include with its element count, no names; `view: "parts"` every element flat — `readable`, a part with its `address` and `ref` for `GetSourcePart`, an informational element with its reason (`informational`, `abbreviated_name`, `duplicate_address`) — and the interface of each piece in `interfaces` (each text once, named by each element's `interface` id): a class's or an interface's method its declaration, a form or a dialog module its opening statement through the period, a local class or local interface its definition, a local method its class's definition (its canonical address the include SAP's navigation names), a local interface method its interface's definition; events and function modules none. `element_types`, `element_name` (exact or a `*` mask) and `parent` narrow the parts view; without it they are `filter_without_parts`, before any request. Without `view` the answer is today's at every `detail`. The views read through `@mcp-abap-adt/adt-code-analyzer`: the outline, then the interfaces' link-include sources, one navigation envelope and one source `GET` per include (design §4.5); an embedder replaces the analyzer with the `codeAnalyzer` option of `EmbeddableMcpServer` / `HandlerExporter`.
  - **`GetSourcePart`** (read-only and full sets, on premise and cloud; `PROG/P` and `PROG/I` on cloud read delivered programs): `object_type` (`CLAS/OC`, `INTF/OI`, `PROG/P`, `PROG/I`, `FUGR/F`, `FUGR/FF` with `function_group`), `object_name`, `version`, `targets` (each an `address` or the outline's `ref`; a short form `{ type, name, … }` resolves only when exactly one element matches, else `not_found` / `ambiguous`), and `start_line` / `end_line` relative to one element. Each element answers its whole lines as SAP holds them, `first_line` / `last_line` in its include, `line_count`, `shares` (`none`, `line`, `statement`) and the include's `source_hash` and `etag`; one element's refusal (the analyzer's codes, or SAP's answer as `{ kind: "sap", … }`) stands beside the others' answers. An event handler is addressed by its `occurrence` and found by the scanner, never navigated. `targets_empty` and `range_needs_one_target` before any request, `range_outside` after the read. It runs outside batch mode.
  - **Compact `HandlerGet`**: `part: "size"` (the types of the sized reads above), `part: "source_part"` (`object_type` `CLASS`, `INTERFACE`, `PROGRAM`, `INCLUDE`, `FUNCTION_GROUP`, `FUNCTION_MODULE` with `function_group_name`, `object_name`, `targets`, `start_line`, `end_line`) and a new `part: "outline"` (`object_adt_type`, `object_name`, `view` and the filters), each routed to the full tool's handler and answering as it does; `object_structure` stays the repository tree. A part, not a tool: compact's tool count is unchanged. The read-only binaries list one tool more, `GetSourcePart`.
- **The ABAP keyword documentation of the connected system (fr0ster/mcp-abap-adt#404): `GetAbapKeywordDocumentation`, and compact `HandlerSystem` action `keyword_documentation`.** Through adt-clients 49's `getKeywordDocumentation()`, one `GET /sap/bc/adt/docu/abap/langu` per call:
  - `query`: the system's page for a word or phrase (a hit list, the topic, or a "Not found" page, which is a success); `topic` with `topic_version` and `language`: a topic exactly as a documentation link of an earlier answer carries it, `''` included (a link is followed only by sending its `version`: measured on both kinds).
  - `detail`: terse the title, the page text and one row per link (`kind`, `object`, `version`, `language`, `label`, `href`); medium and full the whole page read (adt-strategies' `docuPage`: title, text, every link, the version choices); raw the HTML as sent. A body that is no page is answered as sent at every level; SAP's failures (the `500` of `version=1`) are answered with SAP's status, message and page.
  - Served where the system's discovery lists `/sap/bc/adt/docu/abap/langu` (the query form: with its `query` template), read once per connection; elsewhere `support_read_not_served`, the read not sent. A long read (a first page took up to about 100 s on SAP's side on ABAP cloud). On premise and cloud, core and core-ro (one more tool each), compact and compact-ro (one more action); not on `legacy`, and the position form (`uri=`) is offered nowhere (the one position tried answered the start page).
  - **Not in 25.0.0, by the owner's decision:** the definitions of application log objects, job catalogs and job templates (APLO, SAJC, SAJT) — a definition without its content is of no use, and ADT serves neither the application log entries (SLG1) nor the job list, run status or job log (SM37): no collection in the discovery, no feed of either kind, no resource controller (measured on premise and on ABAP cloud, 2026-11-30). Those contents come after 25.0.0: over RFC on premise, over OData on cloud once measured.
- **Three reads served on ABAP Cloud too.**
  - `GetObjectOutline` takes `PROG/P` on the cloud: the programs there are SAP's own, and their outline answers `200` (measured on ABAP Cloud, 2026-11-29, three delivered programs).
  - `GetMainPrograms` and compact `HandlerGet` `INCLUDE` part `main_programs` are listed on the cloud: interfaces-adt 34.2.0 lists `mainPrograms` on the cloud `PROG/I` row (measured: a delivered include answers its main program).
  - `GetEnhancementImpl` is listed on the cloud. ABAP Cloud answers a source code plugin read `403` `SADT_RESOURCE 003` ("No authorization"; measured on the trial); the tool answers that refusal as SAP gave it (the owner's decision). On both kinds a `403` is no longer followed by the repository search that explains the name's type: SAP's answer is the tool's.
  - Live cases on the cloud read delivered objects only (`outline_cloud_read`, `include_main_programs` in the test config); `coverage/mainPrograms.live.test.ts` replaces `readOnly/include/IncludeMainProgramsHandlers.test.ts` and runs on both kinds.
- **Type groups (`TYPE/DG`), through adt-clients 49's `getTypeGroup` (fr0ster/mcp-abap-adt-clients#305).**
  - On premise and on ABAP Cloud: `GetTypeGroup` (part `source` or `metadata`, at a version), its version tools `GetTypeGroupVersions`, `GetTypeGroupVersionSource`, `GetTypeGroupVersionDiff`, `type_group` in `GetObjectVersions` / `GetObjectVersionSource` / `GetObjectVersionDiff`, compact `HandlerGet` `TYPE_GROUP` (both parts) and `HandlerValidate` `TYPE_GROUP` (a free name answers an empty `200`, read as admissible).
  - On premise only: `CreateTypeGroup`, `UpdateTypeGroup` (lock, the source `PUT`, unlock, optional activation), `DeleteTypeGroup` (lock, `DELETE`, unlock: SAP lists no deletion check), `ActivateTypeGroup`, and compact `HandlerCreate`, `HandlerLock` (lock and unlock), `HandlerUpdate`, `HandlerDelete` (one `DELETE` under the caller's `lock_handle`) and `HandlerActivate` of `TYPE_GROUP`. ABAP Cloud refuses a type group's create `403` EU/519 (`S_DEVELOP`, measured on the trial 2026-11-28 and 2026-11-30), so the writes are not offered there.
  - `TYPE/DG` joins the codes of `GetWhereUsed`, `ActivateObjects` and the table's code list (`NOT_YET_SERVED` no longer names it). The read-only binaries list four more tools.
- **A failed tool answer says whether the network, the session or SAP failed** (#394). Every failure answer and every failure entry (`failures`, a `cleanup` carrier's) now carries, when its source holds it, `connection_cause` — the network code the request failed with (`ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT`, …, `ADT_CONNECTION_CAUSES`) —, `session_error` — the connection's session error (`ADT_NOT_CONNECTED`, `ADT_SESSION_REPLACED`, `ADT_RELEASE_PENDING`) — and `session_lost` — SAP answered on a replaced session. They come from the error's typed fields (`connectionCause`, `sessionError`, `sessionLost`) and, on a `client_threw` answer, from the thrown value's listed `code` / `sessionLost`; never its words, an address or a URL. Before, only the words told them apart ("The request failed: ECONNREFUSED"). A network drop (`connection_cause`) leaves the SAP session and its locks in place: once the network is back, the next call continues it; a lost session (`session_error`, `session_lost`) has lost its locks.
- **Read envelopes in the core binaries (`mcp-abap-adt`, `-http`, `-sse`, and their `-ro` binaries), #392.** The model gathers independent reads into one ADT batch envelope with the read tools it knows: `CreateReadEnvelope` answers an `envelope_handle` (128 random bits) and sends nothing; a read called with it is recorded under the next number and sends nothing; `ExecuteReadEnvelope` sends every recorded read stateless, together, and answers each one under its number — what the read answers outside an envelope for the same SAP answer; `DiscardReadEnvelope` and `ListReadEnvelopes` end or list the open envelopes. See [Envelopes in the core binaries](docs/user-guide/BATCH_MODE.md#envelopes-in-the-core-binaries).
  - Admitted: 46 single-call core reads in `tools/batch-handlers.json`, now set-aware (`set: "core"`), each proved by its `oneRequestPerEntry` case — the object reads (`GetClass` … `GetTableType`, `GetFunctionModule` for its metadata), the version, draft, outline, structure, type and transaction reads, `SearchObject`, `GetObjectsByType` (one node structure per envelope), the ATC and runtime reads, `ListServiceBindingTypes`, and the data tools where they are served. Each declares the optional `envelope_handle` and its description ends with one sentence about it. Any other tool given `envelope_handle` is refused `envelope_not_recordable`.
  - A handle is valid only in the session that created it (the instance and its connection context; over Streamable HTTP also its `state_handle` and a digest of the destination and credential headers); an unknown and another session's handle answer `envelope_unavailable` alike. No clock of its own: an envelope ends by its execution, a discard, the instance's close or the held state's idle bound.
  - `--batch-open-envelopes=<n>` (`MCP_BATCH_OPEN_ENVELOPES`, YAML `batch.openEnvelopes`, an embedder's `openEnvelopes`): the consumer's bound on the open envelopes of an instance; no bound when not given. `--batch-parts-per-envelope` applies to an envelope's execution as to every phase.
  - `SessionClose`'s `held` names the open envelopes (`envelopes`). Every core tool but the envelope tools is registered as a loose object, so its listed schema now carries `additionalProperties`; its handler gets the arguments it got before.
  - Measured on ABAP Cloud (2026-11-28): 13 reads of the shared objects in one envelope, each answer equal to the read outside it, without a bound and with a bound of 2.

### Changed

- **Soft-mode integration tests keep their SAP session through a network drop** (#394). The session already survived: the connection keeps its cookies, and the same session, its locks with it, goes on once the network is back (measured on ABAP cloud and on premise). The harness used to lose it. A failed step ended the test, cleanup dropped a lock's handle before its unlock had reached SAP, and the file's single logoff could fail with nothing reported. Now:
  - every step's outcome is read from the answer's typed fields, any outcome but `ok` ends the test, and nothing is sent twice;
  - locks and created objects are owned by the connection until SAP answered their release or delete;
  - cleanup releases every held lock before the YAML policy decides about deletes;
  - every soft-mode `liveSuite` of a file shares the file's one run connection, and the coverage suites' locks are that connection's;
  - the package delete keeps its own lock-free sibling session (PAK/058);
  - a soft-mode connection that still owns a lock, or an object whose create or delete is unconfirmed, fails the file at its logoff and names what is left.

  A soft-mode `HighTester` step that SAP refused now fails its test, as in hard mode; before, a soft run passed over an error answer. A live run can cut the network in process with `MCP_TEST_NETWORK_CUT_REQUESTS` (how many connections it refuses) and `MCP_TEST_NETWORK_CUT_AT`. `src/__tests__/integration/README.md`, "A network drop in soft mode".
- **`@mcp-abap-adt/adt-clients` 49, `@mcp-abap-adt/adt-strategies` 0.30, `@mcp-abap-adt/interfaces-adt` 34.2** (C7 of the library: one member, one endpoint, one request; Node 22 or later, as this package already declares). No tool changes for the model: the same tools, arguments and answers.
  - **Activation.** The library's `activate` members, `activateObjects` and `activateTestClasses` send `POST /sap/bc/adt/activation` alone: after a checklist that does not state its outcome (`activationExecuted="false"` and no message, or no `activationExecuted` and only `W`/`I`/`S` messages) they no longer read `GET /sap/bc/adt/activation/inactiveobjects`, and `analyseActivation` without that list answers "not decided". The server now reads it, once, in that case alone (`src/lib/strategies/activationJudged.ts`, adt-clients' MIGRATION-49 recipe), and judges the activation with it, naming the uris the activation sent; every activation of every tool goes through it. The requests on the wire and the answers are those of 48: an activation still activated, still inactive or undecided reads as before, and a failed list read after a silent checklist keeps 48's words.
  - **Table settings.** `getTableSettings().patchMetadata` is gone: `UpdateTableSettings` and compact `HandlerUpdate` `TABLE_SETTINGS` read the working area with its ETag (`tableSettings`, or `cloudTableSettings` on the cloud, which refuses a read without `ts:isWritableByAMDP`), overlay the named settings with `patchTableSettings` and PUT the whole document with `If-Match` — the same GET and PUT under the same lock. A read without an ETag and a buffering change SAP would drop (`area-key-fields-need-type-g`) are refused at the step `patch` with no PUT, a failed read is answered as it came (step `read settings`), a refused PUT at step `update`. The PUT's header pair is the new `tableSettings.updateMetadata` of `DEFAULT_ADT_HEADERS` (`AdtOperation`), v2 both ways, so an embedder's header port can state it like any other.
  - Compact `HandlerActivate` keeps 48's requests: when SAP's answer leaves the outcome open, the list read is a second request after the activation; in batch mode that second request is refused, as it was when the library made it.
  - The util set's two new slots (`objectOutline`, `navigationTarget`) get a reading: without one every binary failed to load. The codes interfaces-adt 34 adds to its tables — type groups (`TYPE/DG`, #305) and the application log objects and job catalogs and templates (`APLO/TYP`, `SAJC`, `SAJT`, #404) — stay out of every schema until the changes that serve them (`NOT_YET_SERVED`, `src/lib/adtProjections.ts`).
  - The data tools, `SearchObject`, `RunATC` and `GetAdtTypes` hand their bounds on as given now: adt-clients 49 adds none of its own (#391, above).
- **`@mcp-abap-adt/adt-clients` 48, `@mcp-abap-adt/adt-strategies` 0.29, `@mcp-abap-adt/interfaces-adt` 33.** No tool changes for the model: the same tools, arguments and answers.
  - The server's client contract (`src/lib/adtClientContract.ts`) names the identity keys of every atom, as interfaces-adt 32/33 type them (the object's name, its parent's where it has one; a program's and an include's validation also the package; an enhancement's metadata read its type), and the generic answers are `E | IAdtError`.
  - `CreateMessageClassMessage`, `UpdateMessageClassMessage` and `DeleteMessageClassMessage` compose the message's lock window themselves (`src/lib/messageClassMessageWrite.ts`), from adt-clients 48's one-request members, as the library's MIGRATION-48 gives the chain its `create`, `update` and `delete` ran: the class document read at the working area, `LOCK_MSG` (a `403` goes on with the class's handle), the class lock for the message (a `403` takes the plain class lock), the PUT (a removal with `removeMessage: true`), the class `UNLOCK`, then `UNLOCK_ALL` — the same requests in the same order, the locks stateful and the PUT stateless, every lock given up on every way out and the first error thrown the one answered. Two answers differ as the library's note says: a class read SAP refused is answered as a failure rather than thrown, and a removal is read by the `deleted` reading.
  - The three message tools send `update`'s header pair (`messageClassMessage.update`, the same pair as before); the `messageClassMessage.create` / `.delete` keys of `DEFAULT_ADT_HEADERS` stay for the exported `AdtOperation` and are no longer sent.
  - The profiler trace readings of adt-strategies 0.29 refuse an answer that lacks a field their type requires (`traces: <field> is missing`) where they read it as absent before; `ITraceProgramRef.name` and `uri` are optional.
  - The service binding's publication (`UpdateServiceBinding`, `UpdateObjectUnderLock` for a binding) no longer hands the lock handle to the job: adt-clients 48 types the publication lock-free, and the handle was never sent. The lock around it is taken and released as before.
  - In batch mode, a request whose `params` are neither a string, a `URLSearchParams` nor a plain object of string, number or boolean values is refused by adt-clients' batch connection before it is recorded, and takes no number.
- **CI: a newer push to a pull request cancels its older run.** `ci.yml` has a workflow-level `concurrency` group per pull request, and one per run for a push: a push to `main` or `develop` is never cancelled, not even while pending behind another run. No job is renamed: the rulesets still find the required checks by name. `release.yml` is unchanged.

### Deprecated

- **`messageClassMessage.create` and `messageClassMessage.delete` of `DEFAULT_ADT_HEADERS` / `AdtOperation` (`@mcp-abap-adt/lib/adt-headers`)** are marked `@deprecated`: they have no effect since adt-clients 48 (the message tools send `messageClassMessage.update`), and they are removed in the next major. They stay in 25.0.0: removing them is not part of this release. A type annotation only: nothing reads them at runtime.

### Fixed

- **The read-only binaries (`mcp-abap-adt-ro`, `-http-ro`, `-sse-ro`) serve every read `mcp-abap-adt` serves.** 51 reads sat in the high and debug groups alone, so a read-only binary could not call them: the reads of a class's local includes (`GetLocalDefinitions`, `GetLocalTypes`, `GetLocalMacros`, `GetLocalTestClass`), the 14 per-type syntax checks (`Check<Type>`), `ListServiceBindingTypes`, `ValidateServiceBinding` the 28 per-type version tools (`Get<Type>Versions`, `…VersionSource`, `…VersionDiff`) and the memory snapshot reads (`MemorySnapshotList`, `…Get`, `…Delta`), which read what the system holds outside any debug session. Each joins the readonly group with the same name, schema and handler; `mcp-abap-adt` lists each once, as before. With the reads this release adds (`GetSourcePart`, the four type group reads, the keyword documentation), the read-only binaries list 139 tools on stdio (140 on Streamable HTTP, 138 on SSE; against an on-premise system, the data tools aside) and the `check` prompt. Two consequences: access restrictions check the write tools alone, so `CheckPackage` and `ValidateServiceBinding` are no longer checked on `package_name`, as no read is ([ACCESS_RESTRICTIONS.md](docs/user-guide/ACCESS_RESTRICTIONS.md)); `GetFunctionModule`'s search keywords gain `parameters` and `signature`. The compact binaries read the local includes already (`HandlerGet` with `object_type` `LOCAL_DEFINITIONS`, `LOCAL_TYPES`, `LOCAL_MACROS`, `LOCAL_TEST_CLASS`); measured on ABAP Cloud (2026-11-28), on `mcp-abap-adt-ro` and `mcp-abap-adt-compact-ro` alike. The debug-session reads (`DebugGetStack`, `DebugGetVariables`, …) stay `mcp-abap-adt`'s: they work on a debug session only a write tool starts.
- **`GetClass` says where a class's local includes are read**: its description ends with a sentence naming the local definitions, local types and implementations, local macros and local test classes, which have read tools of their own.
- **`GetObjectsList`: one object's refused metadata read no longer ends the whole list** (#398). At `detail` medium and full the second pass reads each object's metadata; every failed metadata read ended the call but one SAP answered `404`, the only refusal kept as the object's answer — so on ABAP cloud one enhancement's `403` ("No authorization to access the resource", its node URI) threw away the whole list. Now any such refusal is that object's, on the batched and the sequential path alike: it stays in the list with SAP's status and message — the exception document's message, else SAP's text body trimmed, none for an empty body; a `404` the same — (`metadata_error` at medium, `METADATA_ERROR` at full, the `# metadata_error` line at terse), and the rest is read and answered. A `401`, a credential refusal, a failure SAP did not answer and a failed envelope still end the call. Every level now counts the objects carrying a refusal: `# refused <n>` at terse, `refused_objects` at medium and full (`0` when none). `docs/user-guide/BATCH_MODE.md`, "`GetObjectsList`".
- **The data tools' row count is a required argument** (#391, items 1–3, the owner's decision). `GetSqlQuery`'s `row_number` defaulted to 100 (`.default(100)`, and `row_number || 100` turned `0` into 100), `GetTableContents`' `max_rows` to 100 (`|| 100`), compact `HandlerGetData`'s `max_rows` to 100 (`.default(100)`, `?? 100`). A consumer reading a filtered selection got its first 100 records. Now the model states the count: `row_number` / `max_rows` are required and handed on as given, `0` included. Measured on the BTP ABAP environment (2026-11-27, `/sap/bc/adt/datapreview/freestyle`): without `rowNumber` SAP answers 100 records (of selections of 163, 249, 1716 and 8466); `0`, a negative count and 2147483647 are refused `400`, 2147483646 is the largest accepted. The descriptions say the argument is required, that SAP refuses `0`, and its largest count. With `@mcp-abap-adt/adt-clients` 49.0.0, which sends the count as given (48 turns `0` into 100).
- **`SearchObject` and compact `search_object` set no `maxResults` of their own** (#391, item 4). It defaulted to 100 (`0` too). Absent, none is handed on, and SAP's own bound applies: the quick search answered 200 hits of 8886 without one, and 200 for `maxResults=0` (BTP ABAP environment, 2026-11-27). The enhancement type lookup's search drops its 20 the same way. With adt-clients 49.0.0.
- **`RuntimeListFeeds` reads every page without `max_results`, and any count given** (#391, items 5–6). Without a count it answered 50 entries, and no count could exceed 1000. Now the pages are read until SAP offers no next one, or until the count given is collected; `max_results` is a whole number of at least 1. SAP's limit stays: at most 100 entries per request (a request without `$top` answered 100 dumps, `$top=500` 100; measured 2026-11-27).
- **`GetPackageTree` / compact `package_tree` and `GetObjectInfo` walk every level without a depth** (#391, items 7–8). `max_depth` defaulted to 5, `maxDepth` to 1 (2 for programs and function groups in a direct call). Absent, every subpackage is walked; `GetObjectInfo`'s non-package objects keep their one tier of type folders, and `maxDepth: 0` is the object alone. `GetPackageContents`' description no longer claims a default of 5 it never had.
- **`GetIncludesList` walks every level of the include tree** (#391, item 9). A depth of 20 no caller could raise cut a deeper tree (`truncated`). It was no cycle guard: each include is read once, and a cycle or a duplicate already ends the walk. The bound and the `truncated` mark are gone.
- **`GetEnhancements` reads every nested include without `max_includes`** (#391, item 10). It defaulted to 50 (`0` too); absent, every include found; given, that many, `0` included.
- **`RuntimeAnalyzeProfilerTrace` and compact profile `analyze` rank every row without `top`** (#391, item 11). It defaulted to 10 (`0` became 1); given, that many, `0` included.
- **`RunATC` sets no `max_findings` of its own** (#391, item 13). It defaulted to 100. Absent, the run is handed no cap and, with adt-clients 49.0.0, carries no `maximumVerdicts`: SAP accepted such a run (BTP ABAP environment, 2026-11-27).
- **`AmdpDebugGetTable` requires `row_number` and sets none of its own** (#391, item 14). It always asked for 100 records; now the consumer states the count, handed on as given. Required because SAP requires it: a data preview without a count is refused `400`, "Cannot fetch data - Invalid value for parameter record limit" (SY 530), on premise and on the BTP ABAP environment alike (measured 2026-11-30 in the AMDP chain of the debugger's integration test, both systems). Compact `HandlerDebugMaintain` `getDataPreview` refuses a call without `row_number` before anything is sent; it was optional there too.
- **`MemorySnapshotGet` and `MemorySnapshotDelta` require `max_objects`** (#391, item 12, the owner). It defaulted to 50. SAP requires a count of the ranking, children and references views (a request without one is answered `400`), so the consumer states it.
- **`GetAdtTypes` takes `max_item_count`, handed on as given** (#391). The object types list always asked SAP for 999. Absent, the request carries no `maxItemCount` (with adt-clients 49.0.0, which drops its own 999): SAP then answers 100 of 375 object types; 999 to 2147483647 answer all, 2147483648 is refused `400` (measured on the BTP ABAP environment, 2026-11-27). The description names both.
- **A terse debugger stop lists every frame** (#391, item 15, the owner). It kept the top 50 and named the depth in `stack_depth`; `stack_depth` is gone (ABAP and AMDP stops, compact stack).
- **An error text is never truncated** (#391, the owner). `return_error` cut SAP's body at 2000 characters, `extractAdtErrorMessage` at 2000, the error log lines at 500 and 1000, and `GetServiceBindingPreviewUrl` an error page's text at 300.
- **The requests a call keeps in flight are the consumer's** (#391, the owner). `SearchSource` on a destination without an ADT batch kept 8 source reads in flight (a caller's capped at 16), and the package walks' single-request reader 8. New option `--requests-in-flight=<requests>` (`MCP_REQUESTS_IN_FLIGHT`, YAML `requests.inFlight`; a positive whole number, else refused at startup) on every binary, and `requestsInFlight` for an embedder (`BaseMcpServer`, `EmbeddableMcpServer`, `HandlerExporter`). Not given: one at a time; over RFC always one.
- **A cut is said in the answer.** When fewer records are listed than the selection holds, terse adds `# rows <listed> of <total>, cut at row_number <n>` (`max_rows <n>` for `GetTableContents`; `HandlerGetData` names the parameter of the read it routes to) after `# total_rows`; `medium` and `full` carry `rows_listed` always, `cut_by` when cut, and `row_number`. `total_rows` is unchanged.

### Breaking

Each of these is described under **Fixed** or **Changed** above; they are listed here because a
consumer on the 24.x contract can notice them.

- **Three arguments are required** (#391): the data tools' row count — `row_number` of `GetSqlQuery`, `max_rows` of `GetTableContents` and compact `HandlerGetData` —, `max_objects` of `MemorySnapshotGet` / `MemorySnapshotDelta` and `row_number` of `AmdpDebugGetTable` (compact AMDP `getDataPreview` too). A call without them is refused before any request to SAP (by its schema; compact `getDataPreview` by its handler); SAP refuses a data preview without a count (`400`, SY 530, measured on both kinds).
- **No default limit of the server's**: `SearchObject` / compact `search_object` (`maxResults`), `RuntimeListFeeds` (`max_results`), `GetPackageTree` / compact `package_tree` (`max_depth`), `GetObjectInfo` (`maxDepth`), `GetIncludesList` (its fixed depth), `GetEnhancements` (`max_includes`), `RuntimeAnalyzeProfilerTrace` / compact profile `analyze` (`top`), `RunATC` (`max_findings`), `GetAdtTypes` (its fixed 999) and the in-flight requests of `SearchSource` and the package walks (8). Without the argument a call reads what SAP gives — more for most, fewer for `GetAdtTypes` (100 of 375 object types) —, and one request is kept in flight.
- **Answers that lost a field or a cut**: a terse debugger stop lists every frame and has no `stack_depth`; `GetIncludesList` has no `truncated` mark; error texts are not truncated.
- **`GetObjectsList` answers a refused metadata read as that object's**, and the call goes on (before, any refusal but a `404` ended the call); every level gains the count of refused objects.
- **`GetEnhancementImpl`'s `403` is SAP's answer**, on premise too: no repository search follows it to explain the name's type.
- **Access restrictions no longer check `CheckPackage` and `ValidateServiceBinding` on `package_name`**: they moved into the read-only group, and the restrictions check the write tools alone.
- **Tool lists grow**: the read-only binaries serve 61 more tools (139 on stdio against an on-premise system, 78 in 24.2.2: the 51 reads moved beside the high and debug groups, the four envelope tools, `GetSourcePart`, the four type group reads and `GetAbapKeywordDocumentation`); `mcp-abap-adt` gains the same new tools and the type group writes; on ABAP Cloud `GetMainPrograms`, `GetEnhancementImpl` and `GetObjectOutline` for `PROG/P` are listed. Every core tool but the envelope tools is listed with `additionalProperties` in its schema. A consumer that indexes the tool list (a tool RAG) indexes it again.

### Migration

See [MIGRATION-25.0](docs/MIGRATION-25.0.md) for each case.

- **Required arguments:** pass `row_number: 100` (`GetSqlQuery`) or `max_rows: 100` (`GetTableContents`, `HandlerGetData`) for the former answer, `max_objects: 50` (`MemorySnapshotGet`, `MemorySnapshotDelta`) and `row_number: 100` (`AmdpDebugGetTable`, compact AMDP `getDataPreview`).
- **The former defaults:** a consumer that relied on another default passes it: `maxResults: 100`, `max_results: 50`, `max_depth: 5` (`GetPackageTree`, compact `package_tree`), `maxDepth: 1` (`GetObjectInfo`; `maxDepth: 2` for a program or a function group read directly), `max_includes: 50`, `top: 10`, `max_findings: 100`, `max_item_count: 999` (`GetAdtTypes`); without one a call now reads what SAP gives, which can be far more or, for `GetAdtTypes`, fewer. For the old parallelism start with `--requests-in-flight=8`.
- **Embedders:** `messageClassMessage.create` / `.delete` of `DEFAULT_ADT_HEADERS` are deprecated (use `messageClassMessage.update`); a header port that states the operations states the new `tableSettings.updateMetadata` too. A consumer of `@mcp-abap-adt/adt-clients` directly follows its MIGRATION-49 (activation no longer reads the inactive objects; `patchMetadata` is gone).

## [24.2.2] - 2026-11-27

### Fixed

- **The server sets no bound of its own on an ADT batch envelope; the consumer's bound counts parts.** 24.2.0 and 24.2.1 split some calls' independent reads into envelopes of at most 300 reads (`READS_PER_ENVELOPE`, a number the server chose; SAP's own limit is not measured). The constant is gone: by default all independent reads of a phase go in one envelope. A consumer who wants a bound sets `--batch-parts-per-envelope=<parts>` (`MCP_BATCH_PARTS_PER_ENVELOPE`, YAML `batch.partsPerEnvelope`; a positive whole number, `1` included, anything else refused at startup, the value not repeated) on every binary, or an embedder's `partsPerEnvelope` option (`EmbeddableMcpServer`, `HandlerExporter`, checked at construction). It counts parts — the requests in an envelope: every read runs once and records its requests, nothing sent, the recorded parts are planned in balanced envelopes of at most that many parts (302 one-request reads at 300 are 151 + 151, 650 are 217 + 217 + 216), answered in order, and a read's requests stay together — one that does not fit starts the next envelope. The plan's part counts are checked before the first envelope is sent: a read that needs more parts than the bound is answered "a read of this step needs N parts in one ADT batch envelope, more than the B parts per envelope set (--batch-parts-per-envelope / partsPerEnvelope); nothing was sent", and nothing of the phase is sent. It applies to every batched phase in one place (`runPhaseOutcome`), so every tool that reads several objects at once keeps it — before, only `GetEnhancements`, `SearchSource`'s source reads, the package walks, the metadata descriptions and the function module group checks were split, while `GetObjectsList`, `GetStructuresList`, `GetIncludesList`, `DescribeByList`, `GetWhereUsed`, `RuntimeListFeeds` and `SearchSource`'s mask searches sent one envelope whatever the count. A failed envelope is answered as SAP answered it; with a bound, an envelope that failed, met a credential refusal or a part SAP answered `401` (its correction envelope's included), or whose format-correction envelope failed ends the phase — in `GetEnhancements` too: no later envelope is sent, and the reads it would have carried answer that failure, as one envelope would have. `GetObjectInfo`'s metadata phase keeps its exception: a failed metadata read, a whole failed envelope included, leaves those leaves without a description and the call answers, the next envelope sent; only a credential refusal ends it. Migration: for about the earlier envelope size, start with `--batch-parts-per-envelope=300`. `docs/user-guide/BATCH_MODE.md`, "Reads of several objects inside one call".
- **`SearchSource` stops reading as soon as `max_hits` is reached; without it nothing is capped.** With `max_hits` the batched path read whole chunks of 300 targets before checking the hits, so `max_hits: 2` over 305 programs read 300 sources; it now reads one target at a time, each round's reads in envelopes (of at most the consumer's bound), counts the hits after each envelope and stops once they reach `max_hits` — inside a function group too, between its includes and modules. A step whose sources hold no query text is not scanned again (with the shipped line match), so the count costs no rescan per target. Without `max_hits` every target is read and every hit answered; an envelope that answered a credential refusal is the last one sent. `exclude` loses its server cap of three substrings (in the schema and in the scan's own check): any number may be given; absent, no line is dropped. A snippet is the whole line, no longer cut at 255 characters by the server. No other parameter of `SearchSource` has a default limit (`max_hits_per_object`, `max_hits`: absent, no limit).
- **`RuntimeGetDumpById` no longer answers an empty success** (#396). With `view: summary` or `formatted` and `response_mode: summary`, it answered `success: true` with no summary and no payload, and with `both` the payload alone. The summary fields are read from the default view's `dump:dump` root. The summary view is an HTML fragment and the formatted view plain text, both labelled in the logon language (measured on ABAP cloud, 2026-11-27), so neither carries a field a reading can rely on. An explicit `response_mode` `summary` or `both` with `view` `summary` or `formatted` is now refused before any request, the refusal naming the view and saying the summary comes only with `view: default`. Without `response_mode`, the default follows the view: `both` for `default`, `payload` for `summary` and `formatted` (it was `both` for every view). The compact `HandlerDumpView` is unchanged: its `summary` already reads the default view.
  - **Migration:** a call that asked `view: summary` or `formatted` with `response_mode: both` gets a refusal now; ask `response_mode: payload` (or leave it out) for that view's document, and `view: default` for the summary.

## [24.2.1] - 2026-11-27

### Fixed

- **`GetWhereUsed` names the class a usage inside a method or section is in.** SAP lists such a usage with no `adtcore:type`: its name is the element (`IF_OO_ADT_CLASSRUN~MAIN`, `CONSTRUCTOR`, `Private Section`), and the class it belongs to is only its `parentUri`. At `terse` and `medium` the row had an empty type and the element's name alone, so nothing said which class used the object (seen on the cloud and on premise). The row is now resolved against the list's own node at its `parentUri`, by that node's type and name: `terse` writes the class once on a `# in CLAS/OC ZMCP_SHR_DUMP_CLS` line after the plain rows of its package, each method or section under it in a new `element` column, one row per element, the class no longer repeated on every row (an answer as large as CL_ABAP_UNIT_ASSERT's 107,174 usages may still be above the client's stdio message limit, `--stdio-message-limit`: it is then answered the transport's error naming both sizes); `medium` gives each element usage the class's `type` and `name` with `element` beside them; columns are read by the header, a column was added; `full` keeps SAP's fields and adds `parent_uri`, `parent_type`, `parent_name`, `parent_package` and `element`. A row with no type and no node at its `parentUri` is answered as SAP gave it, its URI shown.
- **`GetWhereUsed` gives the source lines of the usages inside one using object (`in_object`).** A new optional argument, `in_object` (type and name of one object the answer names), keeps the answer to that object's usages and reads their code lines with one `usageSnippets` request over exactly their `objectIdentifier`s (`POST /sap/bc/adt/repository/informationsystem/usageSnippets`, Eclipse's body: `optional="false"`, `affectedObjects`, the grade all true), as Eclipse reads them for the node opened: each usage with its method or section and the line, trimmed, in a `code` column, one row per line; an object with no usage answers `0 usage(s)`, no error. Without it the call reads the where-used list alone, as in 24.2.0, and stays recordable in batch mode; with it, it is not. The compact `HandlerSystem` `where_used` takes it too. Identifiers, lines and positions are decoded as the where-used answer is (named and numeric references); a refused or unreadable snippet read is the call's failure (step `read where-used code lines`). The request is made here: adt-strategies 0.28.3 reads no `usageSnippetResult`.

### Changed

- **A closed prompt argument lists its values in its description.** A client without completion (`completion/complete`) saw only generic words, e.g. `transport` `action`: "What to do with transport requests." Each closed argument's description is now a short sentence followed by exactly the values its completion offers, both built from the one list (per binary, per system kind, after `--deny-actions`): `object_type` on every object prompt, `unit_test` and `where_used`; `transport` `action` ("What to do with transport requests: create, create_task, list, …"); `transport` `object_type`, which also names the actions that read it ("The object's type (read by add_object, remove_object, move_objects): class, interface, …"); `where_used` `container`; `unit_test` `include_subpackages` ("…: true, false."). Completion is unchanged. See [MCP Prompts](docs/user-guide/PROMPTS.md#autocompletion).
- **A prompt asks for a missing or unserved `object_type` or `action` instead of refusing it.** A client that builds a slash-command hint from argument names only and refuses a missing required argument itself (Claude Code: "Missing required argument: action. Usage: …") never showed the allowed values, and the server never saw the call. `object_type` (every object prompt, `unit_test`, `where_used`) and the `transport` `action` are now optional. With the other required arguments given (`name` on the object prompts, `unit_test` and `where_used`; an absent `name` is still refused invalid-params by the MCP SDK's argument check before the prompt runs), a `prompts/get` without one, or with a value the binary does not serve (unknown, not served on the system kind, or denied by `--deny-actions`), no longer answers invalid-params: it answers a prompt result whose one line names the argument, lists the values it takes (the same list as its completion and its description) and tells the model to ask the user and call the prompt again, e.g. "No action was given. The transport prompt takes: create, create_task, list, get, objects, log, add_object, remove_object, move_objects, sort_compress. Ask the user which one they want, then call it again." `name` and every other required argument stay required; the other refusals are unchanged. See [MCP Prompts](docs/user-guide/PROMPTS.md#refusal).
- **A prompt's description states what it does and names no tool.** The descriptions listed every tool the prompt may call (on the full binaries some twenty names), and `update` paired the reads and writes in a muddled order ("read it and write it with UpdatePackage, GetPackage, …"). Each now says what the prompt does, `update` its steps in words ("reads the object, then writes its new content"), as the tool descriptions do; the tools stay named in the prompt's instruction and on the tool pages' prompt pointers.
- **Terse answers, the remaining tools** (the follow-up named in 24.2.0): `GetObjectInfo`, `GetNodeStructureLow`, `ListATCResults` and the data tools (`GetSqlQuery`, `GetTableContents`, compact `HandlerGetData`) answer terse by default, written by the shared listing writer, and take `detail` (`terse`, `medium`, `full`, `raw`).
  - `GetObjectInfo`: terse the tree as indented rows, the object asked first, each node with its type, name, description and package; several objects each under its `# asked` line, a failed one with its `# error`. Medium and full the tree as JSON, as before; raw the documents read.
  - `GetNodeStructureLow`: terse the count, a row per object (type, name, technical name where it differs, URI when SAP lists it nameless, description), a `# child_node` line per child node with its type and node ID, a `# not loaded by SAP` line per node SAP could not load, and the `# blank` line for a package's blank body. Medium and full the level as JSON, as before; raw the documents read.
  - `ListATCResults`: terse a row per result (display ID, title, check variant, created at, its findings per priority 1 to 4 and its failures, a count SAP did not send left empty) under its `# count`; the run series stays in medium and full. Medium and full the results as JSON, as before; raw the document.
  - `GetSqlQuery`, `GetTableContents`, `HandlerGetData`: terse a row per record under a header of the column names, a blank cell empty, after `# total_rows` when SAP reports the selection's total (none otherwise; the record count never stands in for it). Medium the rows with each column's type and description (the former terse answer); full that with the whole parse, as before; raw the document. The data tools stay off by default.
  - `GetNodeStructureLow`'s terse heads are `# count` and, for a package's blank body read once, `# blank`; compact `HandlerGet` part `node_structure` and `HandlerSystem` action `atc_results` take `detail` and answer as their full tools do; `HandlerGetData` takes `detail` and forwards it.
  - **Migration:** a caller that parsed the default JSON of `GetObjectInfo`, `GetNodeStructureLow` or `ListATCResults` asks for `detail: 'full'` (or `medium`), the former shape; of `GetSqlQuery`, `GetTableContents` or `HandlerGetData` asks for `detail: 'medium'`, the former default.

## [24.2.0] - 2026-11-26

### Highlights

The git loop with abapGit: an agent can find a package's repository, link it, pull, see what
changed, stage, commit and push, on premise and on BTP ABAP Cloud, full and compact, with any git
host over HTTPS and the git credential bound to approved endpoints, never a tool argument. See
[abapGit](README.md#abapgit-the-git-loop-on-a-package).

Answers are terse by default: TSV for a list, every row answered, nothing cut; `detail` (`terse`,
`medium`, `full`, `raw`) chooses the reading before the call, and every JSON answer is minified.
Reads of several objects go in one ADT batch envelope where they were sent one by one. The compact
`HandlerUnlock` is now `HandlerLock` with `action: unlock`. See [Answers](README.md#answers).

Your MCP client can now offer ready-made ABAP requests as slash commands: nine prompts (`create`,
`get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used`, `transport`) that tell
the model which tools to call, in order, with your values filled in. Every binary lists them, on
premise and on BTP ABAP Cloud; the read-only ones list only the prompts that change nothing. See
[MCP Prompts](docs/user-guide/PROMPTS.md).

A structure package or a local (LOCAL) package can now be created, locked and unlocked with no
super package, and under the allowed-packages list a package's lock and unlock, a unit run's
package target, an activation's package entries and a transport's `DEVC` entries are checked by
the package itself. The stdio server no longer loses its client to an answer too long to read.

### Added

- **MCP prompts**: the binaries list up to nine prompts beside their tools, the slash commands a client shows its user (`prompts/list`, `prompts/get`): `create`, `get`, `update`, `delete`, `activate`, `check`, `unit_test`, `where_used` and `transport` (one prompt with an `action` argument).
  - A prompt answers with an instruction that names the tools to call, in order, with the user's values filled in: the full binaries name `Create<Type>`, `Get<Type>`, ...; the compact binaries name `HandlerCreate`, `HandlerGet`, ... with `object_type`. `update` takes `change`, a description in words; the compact `update` reads, locks, writes under the lock and unlocks. A value the user did not give is listed in the instruction as still to fill; a function module also takes `function_group`.
  - Per binary and kind: a prompt lists the `object_type` values whose tools the binary registers on the system kind, and `object_type` completes in lower case and is accepted in any case. The read-only binaries list `get`, `where_used` and `transport` (compact-ro also `check`). A `prompts/get` with a value the binary does not serve is refused with the protocol's invalid-params error naming the served values.
  - The deny list acts through the registered tools: a denied tool or value removes its `object_type` values, and a prompt with none left is not registered.
  - `where_used` takes `text_elements` (`PROG/PX`) with `container` (`program` or `function_group`).
  - The page [PROMPTS.md](docs/user-guide/PROMPTS.md) lists the prompts and values per binary and kind, generated by `npm run docs:tools`; each tool's entry in `AVAILABLE_TOOLS*.md` points to its prompt.
- **`prompts: false`** on `BaseMcpServer` and `EmbeddableMcpServer` registers no prompt, and **`registerAbapPrompts(server, registry)`** (`@mcp-abap-adt/lib/prompts`) registers them on a plain `McpServer` for the tools a registry lists (a plain registration and `HandlerExporter.registerOnServer` register none of their own accord). `HandlerExporter.createRegistry()` returns `CompositeHandlersRegistry`.
- **abapGit through MCP (24.2.0): the git loop on a package.** An agent can find a package's repository, link it, pull, see what changed, stage, commit and push, and read what went wrong, as tool calls, each where the system's abapGit serves it — SAP's own on ABAP Cloud, the open-source abapGit ADT backend on premise ([README](README.md#abapgit-the-git-loop-on-a-package)).
  - **Full tools:** `ListAbapGitRepos`, `CheckAbapGitExternalRepo`, `LinkAbapGitRepo`, `UnlinkAbapGitRepo`, `PullAbapGitRepo`, `GetAbapGitStaging`, `PushAbapGitRepo`, `CheckAbapGitRepo`, `GetAbapGitFile` on both systems; `GetAbapGitBranchInfo`, `GetAbapGitModifiedObjects` and `GetAbapGitErrorLog` on ABAP Cloud; `SwitchAbapGitBranch` on premise. **Compact:** `HandlerAbapGitGet` (`repos`, `external_repo`, `modified_objects`, `staging`, `checks`, `file`, `error_log`) and `HandlerAbapGit` (`link`, `unlink`, `pull`, `push`, `switch_branch`, `branch_info`), each enum holding what its system kind serves. The reads are in the `-ro` binaries; `GetAbapGitBranchInfo` is a write (SAP links the repository, reads the branch and removes the link).
  - **Always listed; availability at call time.** `tools/list` lists the abapGit tools with no request to SAP, `--deferred-logon` included; a call on a system whose discovery does not list `/sap/bc/adt/abapgit/repos` is refused `abapgit_not_served`, nothing else sent. Discovery is kept per system for the process; a failed read is not kept. `HandlerExporter` registers no abapGit tool: they need the MCP server's admission.
  - **Any git host over HTTPS; credentials bound to approved endpoints.** No argument carries a git credential. Over stdio the destination's `<name>.abapgit.yaml` beside its `.env` lists exact remote URLs with a user, a token and optional aliases; over Streamable HTTP the request's `x-abapgit-remote`, `x-abapgit-user`, `x-abapgit-token` headers state one endpoint for that request; over SSE the same headers on the opening `GET`, for that stream. A credential goes only to the remote that matches exactly, and reaches SAP's abapGit request and nothing else ([AUTHENTICATION](docs/user-guide/AUTHENTICATION.md#abapgit-remotes-approved-endpoints), [CLI_OPTIONS](docs/user-guide/CLI_OPTIONS.md#abapgit-endpoints-file)).
  - **Answers are facts only:** statuses, object lists, SAP's message class and number — never SAP's texts, bodies or headers — written as minified JSON or TSV, nothing cut; `detail` `terse` (default), `medium` or `full`, no `raw`. A failure is its fixed words and facts (`status`, `messageClass`, `messageNumber`, `gitHttpStatus`).
  - **An on-premise pull cut off mid-import: unverified.** The on-premise pull runs inside the request; when the MCP client or the connection goes away mid-import, the server does not learn the outcome when SAP's request or its response is lost (an SSE or stdio close logs the connection off; a Streamable HTTP disconnect leaves the call going), and what SAP does then has been neither read in its code nor measured. Read the repository's staging with `GetAbapGitStaging` (compact `HandlerAbapGitGet` `staging`): it shows the current differences and cannot tell which writes came from the interrupted pull (on ABAP Cloud also `GetAbapGitModifiedObjects` and `GetAbapGitErrorLog`). A cloud pull is SAP's job, accepted before the call answers: closing the connection does not stop it.
  - **Long runs end on SAP's answer, no timeout.** On premise link, pull and push run in the call, or with `background: true` as a background run that `DiscardBackgroundRun` cannot cut; an SSE or stdio close logs the connection off; what SAP then does with an import under way is unverified (see the entry above). On ABAP Cloud pull and push are SAP's job, answered `accepted`; `ListAbapGitRepos` shows the run state and `GetAbapGitErrorLog` the log (cloud only: on-premise abapGit keeps no run log in its list).
  - **Access restrictions:** link and pull are refused `abapgit_import_not_allowed` while any `allowed-packages` or `allowed-requests` entry is configured (SAP's import writes subpackages and other packages' objects, and a cloud pull may create a task); push, unlink, branch switch and branch info are checked against the repository's package, read first from SAP's repository list, failing closed ([ACCESS_RESTRICTIONS](docs/user-guide/ACCESS_RESTRICTIONS.md#abapgit)). Every tool and compact action is deniable.
  - **A cloud pull can overwrite only the objects it names (`overwrite`):** `GetAbapGitModifiedObjects` lists what a pull would change — every changed object, the repository's own package left out, with SAP's action (`2` update: changed only in the remote, `3` overwrite: changed in the system, add, delete, re-create, package move), and as package warnings the objects whose package in the system differs from their path's — and a cloud pull without a selection hands SAP's job the whole list, which it imports but for the package warnings with action `5`. `PullAbapGitRepo` and compact `pull` take `overwrite` on the cloud — the listed objects to overwrite, by type and name. Of the objects not named, only a remote-only add or update is imported; a change in the system, a remote deletion and an object of another package keep their system state, and a package warning with action `5` cannot be selected (SAP sets it to not imported). The server reads the list and sends those entries as it answered them (`pull.req.v1`, adt-clients 46.2.0's selective `pullRepo`); SAP's job recomputes the list when it runs and selects by name alone. Refused: `overwrite` on premise, whose pull takes no selection (`abapgit_overwrite_not_declared`), an object named twice (`abapgit_overwrite_duplicate`), both before anything is sent; an object the list does not hold (`abapgit_overwrite_not_listed`) and a name it holds under two types (`abapgit_overwrite_ambiguous`, within one list or across both: SAP matches by name within each list, so only a collision inside one list could take an object not named), after the list is read.
  - **Measured SAP behaviour, documented:** a selective cloud pull imports an unselected object only when it is a remote-only add or update (measured for an update; the rest read in SAP's code); a cloud pull imports inactive objects; on premise `CheckAbapGitRepo` is answered with SAP's `SYNTAX_ERROR`.
  - **Built on five minors:** `@mcp-abap-adt/interfaces-adt-connection` 5.3.0 (the `stateless`, `noLog` and `noResend` request options), `@mcp-abap-adt/interfaces-adt` 30.2.0 (the abapGit contracts), `@mcp-abap-adt/connection` 25.2.0 (which honours those options), `@mcp-abap-adt/adt-strategies` 0.27.0 (the abapGit facts reading) and `@mcp-abap-adt/adt-clients` 46.2.0 (the new `AdtAbapGitClient` members).
- **`--stdio-message-limit=<bytes>`** (`MCP_STDIO_MESSAGE_LIMIT`, YAML `stdio-message-limit`) on every stdio binary: the server's assumption about the most bytes the MCP client buffers for one message. It changes nothing in the client; a value above the client's real buffer brings the disconnect back. Not given or blank, it is the MCP SDK client's default read buffer, 10 MiB. A whole number of bytes from 2097152 (1 MiB for the largest tool list, about 397 KB, plus the 1 MiB read margin); anything else — a YAML list or fraction included — stops the start in fixed words that do not repeat the value. See [CLI options](docs/user-guide/CLI_OPTIONS.md).

### Changed

- **The README opens with what the server does**, grouped by what a user wants (analyse, develop, test, transports, debug, govern, work with agents), each item linked to its page; its Features list is taken from the generated tool listings, and the docs indexes lead with the features. The package and MCP Registry descriptions and the npm keywords name the key capabilities.
- **A denied `HandlerSystem` action leaves its search texts**: `HandlerSystem` lists its actions as `members` per variant, and its keywords and semantic sentence are grouped by action (`tools/tool-search.json`), so `HandlerSystem.where_used` or `HandlerSystem.transports` removes that action's words from `tools/list`. The sentence with every action offered reads as before, the ATC findings and results in one item.
- **On premise, a gateway error's detail reads its header.** `RuntimeGetGatewayErrorLog` with `opid` and `detail_kind` answered "the answer names no gateway error" for every on-premise error: SAP names that page's header section `HEADER`, the cloud's `HEADER_INFO`, and only the cloud's was read. `@mcp-abap-adt/adt-strategies` 0.28.3 reads both.
- **`HandlerUnlock` is now `HandlerLock` with `action: unlock`.** The compact `HandlerLock` takes `action` (`lock`, the default, or `unlock`) and, for `unlock`, the `lock_handle` the lock gave; each action answers as before. `HandlerUnlock` is gone from the compact sets. A deny list narrows the action: `HandlerLock.unlock` and `HandlerLock.lock` each close one, both leave HandlerLock out; `HandlerUnlock` and a prefix naming it (`HandlerUn*`) close the unlock, and a value entry on it (`HandlerUnlock.CLASS`) stops the start, naming its replacements ([Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md)). An unlock without `lock_handle` is refused by the schema, before any connection is opened.
- **`GetTransport` reads a transport task as well as a request.** `transport_number` is a request or a task number (the two cannot be told apart by their form), and the answer's `kind` says which was read, from the document's `tm:root/@tm:object_type` (`T` a task). SAP's one handler answers both (`CL_CTS_ADT_TM_RES_REQUEST_CONT->fetch_request_data`, the same on premise and on the cloud; measured `200` on both, 2026-11-22). A task answers its own header from `tm:task`, its parent request's header apart as `parent_request`, and its objects with their positions.
- **`GetTransport` takes `detail` (`terse` by default, `full`, `raw`)**, as the other transport reads do. Terse answers what the model acts on: a request's header (number, description, type, status, owner, target system) and its tasks as rows (number, owner, status, description, object count), without objects — a task is read by its number for them; a task's header (number, parent, description, type, status, owner), `parent_request` (number, type, status, target system) and its objects as rows of pgmid, type, name and position, with `object_count` (`LIMU` or `R3TR` decides what a move or a removal addresses). Full is the whole parse and raw the document. A terse request no longer lists objects, and the fields beyond these (status text, change dates, client, CTS project, each object's description) are read with `detail: full`. `include_objects` and `include_tasks` stay for compatibility, as terse's choice to leave a task's object rows or a request's task rows out; their counts are answered either way.
  - **Migration for a caller reading a request with `GetTransport`:**
    - A request's objects are no longer in its answer. Read them with `ReadTransportObjects` (every task's entries, each with its task and position), or with `GetTransport` given that task's number.
    - `include_tasks` (default true) yields each task as a summary row (number, owner, status, description, object count), without nested objects.
    - `detail: 'full'` answers the whole parse of SAP's document, so its shape is the parsed document, not the former answer's fields; `detail: 'raw'` answers the document itself.
    - `include_objects` and `include_tasks` are still accepted. With `detail: 'terse'`, `include_objects: false` leaves a task's object rows out, and `include_tasks: false` leaves a request's task rows out; `object_count` and `task_count` stay. With `full` or `raw` neither changes the answer.
  - **A document that is not the transport asked for is refused**, at every detail: a blank answer, another document, or a task or request document naming another number answers "The answer is not the transport request or task asked for: its document names another number, or none." A task's document without `tm:object_type` is still read as the task when its `tm:task` names the number asked, and never as its parent.
- **Compact reads a transport request or task with no new tool:** `HandlerGet` `object_type: TRANSPORT` with `part: metadata` is `GetTransport`'s terse read; `TRANSPORT` without a part still lists the entries (`ReadTransportObjects`). Compact had no read of a request's or a task's own header before.
- **The `transport` prompt's `get` action** reads a request or a task, and is served on the compact binaries too (`HandlerGet` `TRANSPORT`, part `metadata`).
- **Reads of several objects go in one ADT batch envelope where they were sent one by one.** An envelope holds only calls that do not depend on each other; node structures, whose parts cross-talk their metadata inside an envelope, have that metadata read in a second phase. The function module group checks of a group activation (`ActivateObjects`, `HandlerActivate` with `objects`) and of `GetWhereUsed` with several `GROUP|FM` targets read the metadata of two or more modules in one envelope; the answer is the sequential one, the first failure in the references' order (a missing module SAP's `404` part beside the others' `200`s), and a group mismatch now says "only function module metadata was read". `GetEnhancements` with `objects` naming two or more objects (two spellings of one are one) sends every probe (class, program, include metadata) of its untyped objects in one envelope instead of up to three, each kind decided over those answers as before; a probe the decision never reaches decides nothing (a `401` there no longer ends the list), a `401` on one it reaches ends the list as the sequential version does; with `include_nested` an object's includes root is read only after its enhancements answered; as an implementation choice, a phase left with one object's reads, and `GetEnhancements` of one object (or a list naming one), send single requests rather than one-part envelopes. An envelope carries at most 300 reads (`READS_PER_ENVELOPE`, `src/lib/batch/phases.ts`), split into balanced envelopes (301 reads are 151 + 150) in every phase, the level walks (`batchReader`) and `SearchSource`'s source reads included. An envelope whose own request answered `404` once the endpoint is served is reported as the envelope's failure, not as objects missing. Unit-tested only, not yet measured on a system. `docs/user-guide/BATCH_MODE.md`, "Reads of several objects inside one call".
- **Every JSON answer is minified.** The answers of every tool, full and compact, success and failure alike, are written without indentation, where they were indented by two spaces; the indent alone was 23–30% of a JSON answer (measured on premise, 2026-11-22: `GetPackageContents` of a package with its subpackages, 883 objects, 135,322 characters indented and 104,259 minified). The values are the same: a caller that parses the JSON sees no change, and one that matched on the answer's text no longer finds line breaks or spaces between fields. Log lines and files written to disk keep their indent. A source scan (`minifiedAnswers.test.ts`) refuses an indenting `JSON.stringify` in production code outside its allowlist of console writers.
- **What a tool answers at each `detail` is the reading passed into its adt-clients call, chosen before the call; the answers are unchanged.** A tool states one table (`src/lib/detail`, shared with the tools that come next): for each level, the reading of the call's result, or a reading and a pure formatter of what it read. `ListTransports`, `SearchObject`, `GetAdtTypes`, `CreateTransport` and `CreateTransportTask` answer through one; the two creates read the created request or task at every level, the follow-up requests have readings of their own, and terse is a formatter of what those readings read. `ListTransports` reads the listing with adt-strategies' `transportTree`, and the enhancement-type lookup the search hits with `utilSearchHits`, where each walked the XML again. The where-used scope, the service binding types and the preview's service group are read as their documents (`verbatim`), and the service group `CreateServiceBinding` reads after an activation, like a create's task-type change, as its status (`statusOnly`): none of them read the parse. The answers at `terse`, `full` and `raw`, and the requests sent, are pinned on recorded documents and edge cases as the tools answered before (`tests/fixtures/tools/shipped-readings.json`), on premise and, for `SearchObject`, on the cloud. With adt-strategies 0.28.0 the tools read with its fixed readings where each kept its own parse: `SearchObject` (`utilSearchHits`), `GetAdtTypes` (`utilNamedItems`), `CreateTransportTask` (`transportCreated`), `CreateTransport` (its request read back with `readTransportItem` by its number), `ReadTransportObjects` (`transportObjectEntries`), `GetWhereUsed` and `GetStructuresList`'s append search (`utilWhereUsedReferences`, the where-used slot of the util set), `GetInactiveObjects` (`utilInactiveObjects`) and `GetTransport` (`readTransportItem`). Pins changed where the former reading was wrong or its words were its own: a create answer that names no created request is refused in adt-strategies' words (`parseCreatedTransport: the answer names no created transport request or task`, where it said no `tm:root` was found); `CreateTransport` reads a request read back as a bare `<tm:root/>`, or as no transport document, as a malformed read-back: it keeps the created number and says so (it answered "no task" for the one, and refused the other); `GetInactiveObjects` refuses a document of another kind in fixed words that no longer name its root, and refuses a list holding a reference with no address (no `uri` and no `parentUri`), since an activation is matched by it. `GetWhereUsed`, `GetInactiveObjects` and `ReadTransportObjects` are pinned too, from the code before their switch: their answers hold at every level but two, named: `GetInactiveObjects` answers TSV at terse (`type\tname\tparent` under `# count`) and at `medium` its own reading (the objects as JSON) where it answered the parse as `full` does, and `ReadTransportObjects` names a task's entries' task (`# task` at terse, `task` at medium) where the former walk of a task's own document left it out. With adt-strategies 0.28.1 the last two follow: `GetTransport` reads with `transportItem` (a task's unmarked document asked for by its parent's number is not the parent, an ambiguous document is refused), and every repository tree read — the package walks, `GetObjectsList`, `GetObjectInfo`, `GetIncludesList`, `GetEnhancements`' include walk, `ListFunctionModules`, `ListFunctionGroupIncludes`, `GetObjectsByType`, `GetNodeStructureLow` — reads a level with `utilNodeContents`: an object SAP lists without its technical name or URI is listed, and a node SAP could not load is the walk's `not loaded by SAP` row of the type the walk asked for.
- **Read answers are terse by default: identifiers per row — and a short description where the tool reads descriptions and they were asked for — as TSV, every row answered.** A list answers one header line, a row per item and `# <field> <value>` group lines where a value would repeat; nothing is cut and nothing is paged. An item's details come from its own tool. What each level answers is selected before the call — the reading passed into the adt-clients call, or a formatter of what the reads read where the answer is built from several requests.
  - **`detail` added** (`terse` by default): `GetWhereUsed` (the usages grouped by package — a reference is a usage when SAP gave it `usageInformation`, an empty one too; package and container nodes leave; the uri only for a reference SAP listed without a name, which reaches every level, counted), `GetPackageContents` (`# package` groups, `type\tname\ttech_name\turi` rows: the technical name where it is not the name, the URI of an object listed without a name), `GetPackageTree` (indented `type\tname`), `SearchSource` (hits under `# object` lines, `include\tline`; with no `answer`, terse reads hits as lines, snippets at `answer: snippets` or medium/full, which its schema states), `RuntimeListProfilerTraceFiles`, `GetIncludesList`, `GetObjectsList` (identifier rows: type, name, the technical name where it differs, a nameless object's uri — no description, which supersedes the description this entry promised before; at medium and full each object's description comes from its own metadata, see below), `GetStructuresList`, `DescribeByList` (one TSV, `-` for an object not found), `ListFunctionModules`, `ListFunctionGroupIncludes`, `GetObjectVersions` (with `content_uri`), `GetMainPrograms`, `ActivateObjects`, `GetEnhancements` (each object under `# object TYPE NAME`, `name\ttype\tdescription` rows, no source; at medium and full the JSON answer with every source whole — `detailed: false` cut a source past 500 characters to its first 200, and cuts nothing now), `RuntimeListFeeds` (each feed under `# feed` and `# count`, `# next_to` / `# incomplete_second` where SAP has more; descriptors `id\ttitle\tcategory`, variants `feed\ttitle\tquery\tis_default` — every feed, one without variants a row with none, as the variants feed now answers at every level, where such a feed was left out —, dumps `dump_id\tupdated\ttitle` — the dump's text and its repeated link leave —, system messages `id\tcreatedOn\tauthor\ttitle`, gateway errors as `RuntimeGetGatewayErrorLog`'s rows). Compact `HandlerSystem` takes `detail` on `search_source`, `where_used` and `package_tree`.
  - **Terse made compact where the tool had `detail`**: `ReadTransportObjects` (`type\tname\tposition` under `# task` and `# pgmid`), `GetObjectOutline` (indented `name\ttype\tvisibility\tline`, the source named once), `GetAdtTypes` (`name` and the description's first line), `GetObjectStructure` (no include name), `ReadTransportActionLog` (separator lines left out), `ListTransports`, `GetTransaction`.
  - **Writes answer what the next call needs**: `ActivateObjects` / `ActivateObjectLow` on the group path answer the verdict, with messages only when there are any (the objects sent and the prose at full); `LockObjectLow` `{lock_handle}`, compact `HandlerLock` `{lock_handle, state_handle}`; `UpdateDataElementLow`, `UpdateDomainLow`, `UpdatePackageLow` `SUCCESS`; `CreateTransport` `{transport_number, task_number}`, `CreateTransportTask` `{task_number, task_type}`, each with its note; `CreateTableType` / `UpdateTableType` name `stored_version`, the stored definition at full; compact `HandlerLock` `unlock`'s two edge paths `{unlocked: false, reason}`.
  - **Measured on recorded documents**: `GetAdtTypes` on premise, 386 types: terse 10,437 characters against the former terse's 34,153. Estimated from the per-row shape over the live measurements: `GetWhereUsed` of a heavily used class (107,174 references) about 3.5–4 MB, under the stdio limit. The live sizes of the other large answers (`SearchSource`, `GetPackageTree`, `ReadTransportObjects`, `GetObjectOutline`) against their measured baseline are not measured yet (the PR #371 description lists them).
  - **Migration for a caller of these tools:** the former answer is `detail: 'full'` where the tool had no `detail` before; where it had one, the former terse JSON is `detail: 'medium'` (`full` as before; `raw` as below). A caller that parsed the default JSON reads the TSV, or asks for that level.
  - **A type node SAP could not load is reported, not dropped**: `GetPackageContents` and `GetPackageTree` answer it as a row (`not loaded by SAP` with its type), and `SearchSource` names it (`not_loaded`), at every level. So is a package's own level SAP could not load (a `DEVC/K` row, never an empty package), and a `DEVC/K` node it could not load is never walked as a package of that name. An object SAP lists without a name is listed, told apart by every identity field it carries, in any case (contents: a `uri` column beside `tech_name`; the tree: its technical name and URI after its empty name; `tech_name` and `uri` at medium and full), and `SearchSource` never scans it: it names it (`incomplete`, `# incomplete PACKAGE TYPE tech_name=… uri=…` at terse). A subpackage SAP lists without a name is listed and never read: no request names it, and its named siblings are walked.
- **A transport entry SAP lists without a name or a type is answered, not dropped** (adt-strategies 0.28.2, adt-clients 47.0.2; Codex P1-4). `GetTransport` reads it from `transportItem`'s `incompleteEntries`: at terse a task lists it under `incomplete_objects` with every identity field it carries (pgmid, type, name, position — the ones it lacks absent), and `object_count` counts it; medium and full parse it with the document, raw is the document. `ReadTransportObjects` reads with `transportObjectEntryList`: terse a `# incomplete` line per such entry, its `task=…`, `pgmid=…`, `type=…` and `position=…` tab-separated, `# count` counting it; medium `incomplete_objects` beside `objects`, `count` counting it. Until now such an entry was left out of every answer.
- **An answer is the complete result or an error, never a partial one** (the owner's rule). **Completeness holds by construction** (the owner's decision): every terse and medium list is written by `src/lib/detail`'s listing writers (`writeListing`, `writeJson`, `writeJsonList`, `writeJsonRoot`) from the reading's own lists — each tool states a column schema for every list its reading holds (`RowSchemas`, `JsonSchemas`: a list without one, or a schema bound to another list, does not compile), and the writer reads each list from the reading by its key and writes one row, mark line, bullet or entry per item, every cell from that item, a tree depth first from its root; a list call's objects are parts, each its own listing (`parts`, `nest`). A kind of item the approved answer leaves out by definition is named with its reason in the tool's schemas (`omitting`, `omitted`): GetWhereUsed's package and container nodes at terse, ReadTransportActionLog's separator lines, ListTransports' exact repeats of a request, GetObjectOutline's component links at terse. Every cell, head label and value, header cell, mark word and bullet is escaped (a tab or any line terminator in SAP's text — line feed, carriage return, vertical tab, form feed, NEL, U+2028, U+2029 — can add no column and no line; a row's first cell starting with `#` is escaped at every depth of a tree, its root included, and so is a header line's); a mark's words are tab-separated cells, so two lists of words never render alike. Only the writers make a written answer (`Written`'s constructor takes a token its module does not export), and a source scan keeps the line renderer and the cell escapes to `src/lib/detail`. The tools so written: `GetPackageContents`, `GetPackageTree`, `GetObjectsList`, `GetObjectsByType`, `ListFunctionModules`, `ListFunctionGroupIncludes`, `GetIncludesList`, `GetStructuresList`, `GetEnhancements`, `SearchSource`, `SearchObject`, `DescribeByList`, `GetWhereUsed`, `GetMainPrograms`, `GetAdtTypes`, `GetTransport`, `ReadTransportObjects`, `ListTransports`, `ReadTransportActionLog`, `RuntimeListFeeds` (and compact `HandlerDumpList`), `RuntimeListSystemMessages`, `RuntimeGetGatewayErrorLog`, `RuntimeListProfilerTraceFiles`, `GetATCFindings`, `GetATCResult`, `GetInactiveObjects`, `GetObjectVersions`, `GetObjectOutline`, `GetObjectStructure`, `GetTransaction` and `GetPackage`; the generic parse of `full` and the responses of `raw` reshape nothing. The readings the writers take hold every item: the assembled package tree places an object whose package it does not reach at its root, and GetObjectStructure's tree a node whose parents loop back to it as a root and two nodes sharing an id as two. A schema is taken only when it writes every list its items hold, at any depth (a list item's own lists, an object holding lists two objects down): `entries` requires its child schemas when the items hold lists, `values` and `marks` refuse items holding lists, a part writes a listing of exactly the value it writes (`parts`, `partsOf`), and the facts written beside the lists (`writeJson`'s `rest` and `after`, an entry's own members) hold no list. A reading holding, at any depth, a member typed `unknown` or `any`, a Map, a Set or a record of lists does not compile in a listing; `writeWhole` takes a reading object, never a string. A JSON list may be written under any name, `__proto__` included: the members are own properties. `GetStructuresList` at terse writes each failure of a node not read as a `# failure` line holding it as one JSON cell, after the node's `not read` row (the structure read's and the table read's), and each append candidate SAP refused to read is its `# append_candidate_unread` line followed by its failures, where only the node's `not read` cell and the candidate's name were written. A list call's JSON entry (`GetIncludesList`, `GetStructuresList`, `GetWhereUsed`, `RuntimeListFeeds`, `GetEnhancements`) is the object's answer whole: an answer of several content parts an array of each, where its first part alone was written. The after-the-fact identity guard of the earlier rounds (`completeAnswer`, the `incomplete_answer` error) is gone: no call answers `incomplete_answer` any more. **A call for several objects writes its terse text by the same writers**: `GetPackageTree`, `GetObjectsList`, `GetIncludesList`, `GetStructuresList`, `GetEnhancements`, `RuntimeListFeeds` and `GetWhereUsed` write each object's own terse listing, and a failed object as its escaped head line (`# asked`, `# parent`, `# object`, `# structure`, `# feed`) and one `# error` line holding its JSON as one escaped cell, where they glued the single answers' texts — so a name holding a line break or a tab adds no row and forges no `#` line. A failed parent of `GetObjectsList` is `# parent TYPE NAME` then `# error`, where it was `# parent` and its JSON. A list call chooses its answer per level through a table, as a single call does. `GetObjectsByType` answers TSV by the listing writer — `# parent`, `# node_id` and `# count` lines, then `type\tname\ttech_name\turi` rows (and `description` with `with_short_descriptions`, on by default), each node SAP could not load its `# not loaded by SAP` line and each child node its `# child_node` line — where it answered grouped prose (`Found N objects …`, `   - NAME` lines and a summary); the unused text builders `tsv`, `groupedTsv`, `indentedTsv` and `GetObjectStructure`'s `treeText` are removed, so no terse text is built outside the writers. `GetPackage`, `GetATCFindings` and `GetATCResult` choose their answer per level through a table. **Terse lists what SAP returned** (the owner's rule): no row or line exists only to say that something asked for is absent — a consumer reads that with its own call — while what SAP itself returned stays, incomplete objects and nodes SAP could not load included. `DescribeByList` at terse answers rows only for the objects SAP described (and `# error` for a refused search), where it answered `NAME\t-` for one it did not; at medium and full every object asked is its entry, one no search found `{ name, type?, found: false }`, where it was left out (or answered as an empty result); its child searches read at the level's reading — medium and full the search's whole parse, each hit's URI kept, no TSV wrapped — and a second search that fails is that object's error, never a silent skip. `GetObjectsList` answers the URI of an object SAP listed without a name at terse (a `uri` column) and at medium, so two such objects stay apart, and each node SAP could not load is its own `not loaded by SAP` row at terse, medium and full (two stay two, in the package walks too; at raw, SAP's XML carries them), where it was an empty success. **`GetObjectsList` reads in two batched passes** (the owner's decision): in a batch SAP's node structure assigns short texts by row index from a static table every part of the envelope grows (`CL_SEU_ADT_RES_REPO_STRUCTURE`, `get_the_shorttexts`, `INDEX start_tabix + sy-tabix`), so the descriptions of a batched part belong to other parts. Pass 1 reads the node structures in batch for the objects' identities alone (type, name, technical name, uri), never their descriptions; terse makes no second pass and answers identifier rows; medium and full read each object's own metadata in a second batch envelope (independent GETs) and take its description from there, an object whose type has no metadata read keeping none; a pass-2 read that fails is the call's error; an object SAP listed without a name is read by its URI, never by an address built from an empty name. `with_short_descriptions` now says whether medium and full read the descriptions; raw holds every response of both passes. `ListFunctionModules` and `ListFunctionGroupIncludes` do the same: a `uri` column at terse and the URI at medium for a nameless child, and each node SAP could not load as its own row at every level. `SearchObject`'s terse rows are escaped as every TSV is (a tab or line break in a description). `ListTransports` writes every request its listing holds: one SAP gives no number is a row (terse) or an entry (medium) with an empty number, every other field written — where the call answered `incomplete_answer`; a request SAP lists through several branches is written once only when it is the same request again (number, every attribute, link and task alike), and the same number with other content is written again, where the first branch's alone was kept; full and raw answer the document as it is.
- **The `detail` parameter has one text on every tool** (the owner's option A): what each level holds, no syntax named — terse what a next call needs, the identifiers and a short description; medium every item the tool read, with its main properties; full the tool's whole answer; raw what SAP sent. A tool lists the levels it offers (the abapGit reads have no raw). No answer changes; the 181 tools that take `detail`, and the compact actions that do, all carry it, where each stated its own words, some of them stale.
- **The batch and long-running sentences of the tool descriptions say what a call gives back in plain words**: a recordable call "gives back empty content at once", a long run "gives back a run_handle at once", a batch rule names "every … item" (plan step 10.4's rule for the notes).
- **The abapGit tools write their lists by the listing writers** (merged from the abapGit work): `ListAbapGitRepos`, `CheckAbapGitExternalRepo`, `GetAbapGitBranchInfo`, `GetAbapGitModifiedObjects`, `GetAbapGitStaging` and `GetAbapGitErrorLog` at terse and medium, every repository, branch, object and file one row; `LinkAbapGitRepo` and `PullAbapGitRepo`'s objects by the JSON writer. Four answers change their layout, nothing in them dropped: `CheckAbapGitExternalRepo` and `GetAbapGitBranchInfo` write `# access_mode` before the header, `GetAbapGitStaging` writes `# author` and `# committer` first, and `GetAbapGitModifiedObjects` and `GetAbapGitStaging` write each `# list` line before that list's own header, where one header stood above all the lists.
- **`detail: 'raw'` is what ADT sent, on every tool, in the shape the tool has** (`src/lib/detail/wire.ts`). The shape is the tool's, not the call's; the `detail` parameter's shared text says what raw holds for every tool alike — what SAP sent — and this entry names each tool's shape. A tool that reads one document answers it as it came: `GetPackage`, `GetATCFindings` and `GetATCResult` now answer their document with no JSON of ours around it, compact `HandlerUnitTestResult` and `HandlerCdsUnitTestResult` the result document (no `{ success, run_id, run_result }`), compact `HandlerDumpList` the page's feed. A tool that assembles reads always answers a JSON array of every response the call got, in read order, each `{ "status", "body" }` as ADT sent it, an array even when the call read one: `GetPackageContents`, `GetPackageTree`, `GetObjectsList`, `GetIncludesList`, `GetStructuresList`, `ListFunctionModules`, `ListFunctionGroupIncludes`, `SearchSource`, `DescribeByList`, `GetEnhancements`, `GetWhereUsed` (one object too: the scope read beside the usages is in it), `GetUnitTest`, `GetCdsUnitTest`, `GetUnitTestResult`, `GetCdsUnitTestResult`, the unit-test runs (`RunUnitTest`, `RunProgramUnitTest`, `RunFunctionGroupUnitTest`, `RunFunctionModuleUnitTest`, `RunCdsUnitTest`, `RunAbapUnit`, a synchronous run's one response too), `RuntimeListFeeds`, `CreateTransport`, `CreateTransportTask` (its create and its type change), `CreateTableType` and `UpdateTableType` (their writes and the metadata read back) and `ActivateObjectLow`/`ActivateObjects`; each answered `full` at `raw` before, or its parse wrapped in our JSON. A failed read is there as its failed response — a refusal the connection answers or throws, with its status and body — never as a gap: a `SearchSource` source read SAP refused; `CreateTransport` answers a failed read-back, with SAP's response or with none (a refused credential, a timeout, an abort), as `{ responses, read_back }`, the same note `full` explains beside the responses read, never a silent success. A body the connection hands over as an object is recorded as its JSON text, bytes (a `Buffer`) as their UTF-8 text in every reading — `GetPackage` and the ATC readers included — never `[object Object]` or their numbers; the connection decodes bytes before any analyser reads them, so an `exc:exception` answered `200` is refused whether it came as bytes or as text. When `full` is an error, or reports a read that failed or could not be read — an `error` member, a non-empty `failures`, `unreadable`, `append_candidates_unread` or `includes_unread`, `appends_unavailable: true` (`feed_types` with a dumps filter neither feed takes answers each feed's refusal) — `raw` answers `full`'s answer as an error. A part of a batch envelope answered outside `2xx` is a failed exchange whatever the envelope's status, answered or thrown, its status line read as the batch client reads it (any whitespace before the code). On a parse failure — every exchange, every batch part included, answered `2xx`, our reading refused it (an outline `200 <html/>`) — `raw` still gives the documents, while `full` gives the parse's error. Otherwise `raw` is the documents, a failed exchange `full` neither refuses nor reports there as its failed response. A one-read tool whose call read another number of documents is the error `raw_shape`. **Migrating:** a caller that read `raw` as JSON of our fields reads `full`; one that read an assembled tool's `raw` parses the array of `{ status, body }`, a one-read call's too.
- **`RuntimeGetGatewayErrorLog` answers the error log's real fields, reads an error's detail by its OPID, and is served on the cloud too.** adt-strategies 0.28.0 reads the feed as SAP's code writes it on both systems (`/IWBEP/CL_ERROR_LOG_FEED_PROV->build_feed`, read on premise and on the cloud; the cloud run is a live test not yet run): each error's `opid`, `kind`, `type`, `shortText`, `transactionId`, `dateTime`, `username`, `userId`, `client`, `package`, `applicationComponent`, `requestKind` and `detailUri`. Terse answers a TSV row per error — `opid`, `detail_kind` (the kind its detail is read under), `dateTime`, `type`, `shortText`, `username`; medium and full every field. `opid` with `detail_kind` reads that error's detail (`/gw/errorlog/{kind}/{opid}`, SAP's viewer looks an error up by its OPID, not its transaction id), and `error_url` takes an entry's `detailUri`. The detail is SAP's HTML, read into the error's fields under `error` (the list's fields of the error, then its service, context, source and call stack). At `detail: 'raw'` the list answers the Atom document and the detail the HTML, as ADT sent them.
  - **Migration:** the former list is `detail: 'full'`. An error's detail was read by its feed link; it is read by `opid` and `detail_kind`, or by the `detailUri` the list answers at medium or full.
- **`RuntimeListSystemMessages` takes `detail`** (`terse` by default: a TSV row per message, `id\tcreatedOn\tauthor\ttitle`; medium and full the former JSON; raw the feed) **and answers what SAP writes for an SM02 message** — `id`, `messageId`, `title`, `text`, `createdOn`, `updated`, `createdBy` and `author` (adt-strategies 0.28.0). Its description no longer promises a severity or a validity period, which SAP's feed does not carry. `RuntimeListFeeds` pages system messages by their id and update time, and gateway errors by their entry id and time.
- **adt-strategies ^0.28.3, adt-clients ^47.0.2 and interfaces-adt ^31.0.0** in every package that names them.
- **`CreateTransport` never loses the number of a request SAP created.** When its read-back fails — SAP refused the credentials, refused otherwise, or answered what is not the request created — the call succeeds with `transport_number`, `task_number: null` and the note "the request N was created, but reading it back failed (authentication | server | malformed): read it with GetTransport, transport_number N", at `terse`, `medium` and `full`; the call was refused before. `full` answers the parse of the create's answer, where it was the document; at raw a refused read-back is there as its refused response.
- **Compact answers as the full tool it reads through, at every `detail`.** `HandlerGet` takes `detail` for `PACKAGE` (part `contents`: `GetPackageContents`' answer), `INCLUDE` (part `main_programs`: `GetMainPrograms`') and `TRANSPORT` (`ReadTransportObjects`', part `metadata` `GetTransport`'s); `HandlerDumpList` answers a page in `RuntimeListFeeds`' shape (TSV by default, the JSON page at medium and full); `HandlerProfileList` and `HandlerTransportCreate` take `detail` and pass it on. `HandlerSystem`'s actions already did.
  - **Migration for a compact caller:** `HandlerGet` `part: contents` answers `GetPackageContents`' rows (`type\tname\ttech_name\turi` under `# package`, `# asked` per package with `package_names`), every member: `max_results` is accepted and cuts nothing, where it capped the list at 100 by default. Its header is `type\tname\ttech_name\turi`: the technical name where it is not the name, the URI of an object SAP listed without a name. `HandlerDumpList`'s JSON page is `detail: 'full'`.
- **`detail` takes a fourth level, `medium`**, between `terse` and `full`: every field of the reading, without XML leftovers. Until a tool gives it a reading of its own it answers exactly what `full` answers, on every tool that takes `detail`, full and compact. `terse`, `full` and `raw` keep their meaning, so existing calls are unchanged.

### Fixed

- **A package with no super package can be created, locked and unlocked.** SAP allows no super package for a structure package or a package in software component `LOCAL`; in an ABAP-Cloud-type component the top level must be a structure package (TR 462). Such a package was refused before any request: `CreatePackage` and compact `HandlerCreate` `PACKAGE` required `super_package`, and `LockObjectLow` and compact `HandlerLock` `PACKAGE` answered "super_package is required for package locking.". SAP's package lock reads the package by its name alone, and adt-clients' `AdtPackage.lock()` sends the LOCK from the name alone; a create with no super package writes an empty `<pak:superPackage/>` (measured on premise, 2026-11-21: create `201`, LOCK `200`, UNLOCK `200`).
  - `CreatePackage` and `HandlerCreate` `PACKAGE`: `super_package` is optional, the package this package belongs to.
  - `LockObjectLow` and `HandlerLock` `PACKAGE` lock the package by its name alone: `super_package` stays an optional argument, and `HandlerLock`'s description names `PACKAGE(object_name*, super_package)`.
- **A package's lock and unlock are checked by the package itself (security).** Under the allowed-packages list, a `PACKAGE` lock was checked by the `super_package` it was given, never by the package it locked, and an unlock by nothing, so a package outside the list could be locked and, under that lock, written. `HandlerLock` (`lock` and `unlock`), `LockObjectLow` and `UnlockObjectLow` with `object_type` `PACKAGE` now check `object_name`, by the same rule as every package argument, and `super_package` is checked only on a package create (`CreatePackage`, `HandlerCreate` `PACKAGE`), where it is sent; on the lock it is accepted for compatibility and reaches no check, and `CheckPackage`'s is no longer checked either. A package's update and delete were already checked by `package_name`.
- **`SearchSource` sends a single target, and any phase of one read, as single requests.** A single target and any phase of one read (one mask's quickSearch, a walk level of one node structure, a round of one source read) went as an envelope of one part; they now go as single requests, an implementation choice. Several targets' rounds stay in envelopes.
- **`GetPackageContents`, `GetPackageTree`, compact `HandlerGet` `contents` and `GetObjectInfo` (its structure, whatever its options) read one node structure at a time over RFC.** They kept 8 single requests in flight on any connection; over RFC, one ABAP session, parallel reads were measured lost (`SearchSource`, 2026-09-26). The rule is one function now, `readsInFlight` (`src/lib/connectionKind.ts`), which `SearchSource` reads too: one at a time over RFC, 8 over HTTP. A batch connection or a forwarding view over an RFC connection reads as RFC (`withSystemKindOf` carries the transport kind; adt-clients' `AdtBatchConnection` has no `getConfig`). Unit-tested; not yet measured for these tools.
- **`GetObjectInfo`: the structure first, as single requests; with `include_descriptions: true` the leaf metadata phase second, the same on every destination.** The batched walk sent its node structures in envelopes (they cross-talk there); it now sends each alone, then the leaves' metadata in envelopes of at most 300, balanced (before: one envelope, unbounded). The sequential version took each description from the node structure; it now reads the same leaf metadata, one request each, so both paths answer from one source. A leaf whose metadata read SAP refused — a `401` included — has no description and the call answers, on both paths; before, a `401` there ended the batched call alone. `include_descriptions: false` (the default) reads no leaf metadata; the structure is read as single requests whatever the option says, and the enrichment searches (`enrich`) run as before.
- **`GetObjectStructure` answers every node of the document**: a node whose parents loop back to it is a root of the tree, and two nodes sharing an id are two — where the call answered `incomplete_answer`.
- **`GetEnhancements` answers every object it read, at medium and full** (with `detailed: false`), where an object without enhancements was left out: such an object is its entry with `total_enhancements: 0` and `enhancements: []`, a probe SAP refused in its `unreadable` beside it — nothing read is filtered out. `total_objects_with_enhancements` counts the objects holding at least one enhancement, `total_objects_analyzed` every object read. Full answers what medium answers, so a refused probe of an object without enhancements is in `full` now, and `raw` then answers `full`'s answer as an error (the failed-read rule of `raw`, below), where it answered the documents. **Migrating:** a caller that took every listed object for one holding enhancements reads `total_enhancements`.
- **Dependency: `@mcp-abap-adt/connection` `^25.2.1`** (`@mcp-abap-adt/lib` and `server-runtime`; was `^25.2.0`), from the registry: the connection that carries sap-rfc-lite `^0.4.1`, so the tree holds one copy of it.
- **Dependency: the optional `@mcp-abap-adt/sap-rfc-lite` `^0.4.1`** (`@mcp-abap-adt/lib`; was `^0.4.0`), from the registry: an RFC client no longer stays locked forever after a failed call, and its unlock no longer runs on another thread (undefined behaviour in 0.4.0).
- **A hanging unit test file fails the run with its name.** The runner takes `--file-timeout <seconds>`, and `npm test` passes `600`: a file still running then has its process tree ended as it is when the bound fires (every process still under the file's, whatever group or session it is in; a descendant reparented away before then is not reached), is named on stderr with the last test it started once its close is seen, and fails the run, while the other files run on and the run's end lists each file past the bound as `stopped` or `kill failed`; a tree that cannot be ended fails the run at once. Before, nothing bounded a file, and a hang ran until CI's 45-minute job timeout cancelled the job with no test named. The slowest unit file measured in CI took 194.5 s. The runner refuses the option under a live npm script and for any file under `__tests__/integration` or `__tests__/admin`, by its place on disk: live runs stay unbounded.
- **A task number read through `GetTransport` showed the parent request's type and target, with no objects.** SAP answers a task's number with the task's document, whose `tm:request` holds the parent request's header, and `GetTransport` read that element as the item read (measured on premise and on the cloud, 2026-11-22). A task is now read from `tm:task`; the parent is answered only as `parent_request`.
- **A unit run's package target is checked against the allowed packages (security).** `RunAbapUnit` and compact `HandlerUnitTestRun` take a run target, and a target of kind `package` names a package in `target.name`; the allowed-packages check read only top-level arguments, so a run of a package outside the list was sent to SAP. Such a target is now checked before the run request is sent, by the same rule as every package argument (exact, prefix, subtree; a subtree entry first reads the package tree), and refused `package_not_allowed`, or `package_tree_unreadable` when that tree cannot be read, naming `target.name`. The package named in the target is checked; the subpackages a run with `include_subpackages` covers are not checked one by one. An object target (a class, a program, ...) and `HandlerUnitTestRun`'s `tests` list are not checked: the server makes no call to find an object's package.
- **An activation's package entries are checked against the allowed packages (security).** `ActivateObjects`, `ActivateObjectLow` and compact `HandlerActivate` activate the entries of `objects[]`, a package among them (`DEVC/K`), and compact `HandlerActivate` one object by `object_name`; no check read them. Each entry the activation reads as a package — the code `DEVC/K` in either case, the main type `DEVC`, the name `package`, and `HandlerActivate`'s `object_type` `PACKAGE` or such an `object_adt_type` — is now checked by the same rule as every package argument, before the call's own requests are sent, refused `package_not_allowed`, or `package_tree_unreadable` when a subtree entry's package tree cannot be read, naming `objects[].name` or `object_name`; a list with one outside package is refused whole. Any other entry is not checked.
- **A transport entry of type `DEVC` is checked against the allowed packages (security).** SAP's ADT layer accepts a package entry in a move, an add and a remove (`CL_CTS_ADT_TM_REST_RES_CONT->move_objects`, `CL_CTS_ADT_TM_RES_REQUEST_CONT->add_objects`, `remove_locked_objects`, read on premise and on the cloud; not measured), and only the request numbers were checked. Each `DEVC` entry of `MoveTransportObjects` and compact `HandlerTransportMoveObjects` (`objects[].object_name`), and the `object_name` of `AddTransportObject` and `RemoveTransportObject` with `object_type` `DEVC`, is now checked by the same rule, before the call's own requests are sent, refused `package_not_allowed`, or `package_tree_unreadable` when a subtree entry's package tree cannot be read; the type is read in any case, and an entry of type `DEVC` is checked whatever its program id (`pgmid` absent, blank, `R3TR` or another). Any other entry is not checked: the server does not map an object to its package.
- **A package create's super package must be readable under the allowed-packages list (security).** SAP creates a package with no super package when the named one cannot be loaded (`CL_PACKAGE->create_new_package`: `load_package … IF sy-subrc NE 0. CLEAR c_package_data-parentcl.`, read on premise and on the cloud), so a parent an exact or prefix entry admits by name (`ZTEAM*` admitting a `ZTEAM_NOPE` that does not exist), or a subtree's root matched by name, let a package be created top level, outside the tree it was checked for. While an allowed-packages list is configured, `CreatePackage` and compact `HandlerCreate` `PACKAGE` now read the given `super_package` through the call's package reader before the create is sent; a parent that cannot be read is refused `package_tree_unreadable` naming `super_package`. Without a list nothing is read. The simple strategy (`listedAccessChecks`) now makes that one read. A package read counts only when the document SAP answers names the package read: an empty `200`, or another package's document, is unreadable, for the parent read and for every step of the subtree walk alike. The create sends the parent exactly as the check read it, trimmed and upper-cased (`package_name` too); a blank or whitespace-only `super_package` is not given, so nothing is read and the package is sent with an empty super package.
- **`CreatePackage` and `HandlerCreate` `PACKAGE` describe the super package as SAP treats it:** optional; a package without one is top level, which SAP allows for a structure package or a package in software component LOCAL; in an ABAP Cloud software component the top level is a structure package (`TR 462`); a given super package must exist, and SAP creates the package with no super package when it is missing.
- **The `transport` prompt's `action` and `where_used`'s `container` are accepted in any case**, as `object_type` is: `action: "CREATE"` reads as `create`, `container: "PROGRAM"` is sent as `program`. One rule matches all three (`lowercaseKeyed`, `matchServed`), each over its closed set of values; the completion lists stay lower case. `container` completes only while the `object_type` given so far is `text_elements` (in any case) or none is given yet, as `transport`'s `object_type` completes only for an action that reads it.
- **The docs name both forms Claude Code shows a prompt in**, in its documentation's words: "Claude Code lists each MCP prompt as `/servername:promptname (MCP)`. Typing `/mcp__servername__promptname` also runs it." (README "Prompts", PROMPTS.md, CLIENT_CONFIGURATION.md). Other clients show prompts in their own pickers. PROMPTS.md's example no longer passes `package_name=ZPKG`, which Claude Code would send as a positional value. The README's multi-word `update` example is a `prompts/get` arguments object, since a slash command's arguments are split on whitespace; the single-word slash examples stay.
- **A `function_group` the prompt does not read is refused, not dropped.** Given with an `object_type` whose steps read no function group (anything but `function_module`), `prompts/get` answers the protocol's invalid-params error: `<prompt>: function_group is read with object_type function_module only.`"
- **`@mcp-abap-adt/lib/prompts` exports `registerAbapPrompts` alone**, what an embedder's plain registration needs and HANDLER_EXPORTER.md documents. Its signature names `McpServer` (the SDK's) and `CompositeHandlersRegistry` (`@mcp-abap-adt/lib/handlers`). The builders, rows, refusal words and types the subpath also exported before any release (`abapPrompts`, `registerPrompts`, `promptSourceOf`, `PromptSource`, ...) are internal.
- **A function module's unit run states what SAP runs: the ABAP Unit tests of the module's whole function group.** SAP replaces a `FUNC` run object by the function group holding the module (`CL_AUL_TEST_SUITE->replace_func_w_fugr`, the same on premise and on the cloud; read, not run). `RunFunctionModuleUnitTest`'s description and `function_module_name`, the run target's `type`, and `RunAbapUnit`'s and `HandlerUnitTestRun`'s descriptions for `FUNC` say so. The `unit_test` prompt names a function module by its own name on the full and the compact set, declares and passes no `function_group` (`RunFunctionModuleUnitTest` keeps its own `function_group_name`, which its sync runner needs), and its instruction for a function module opens "Run the ABAP Unit tests of the whole function group of the FUNCTION_MODULE …".
- **The stdio server no longer loses its client to an answer too long to read.** The MCP SDK's stdio client buffers at most 10 MiB (`STDIO_DEFAULT_MAX_BUFFER_SIZE`): its `ReadBuffer` checks the unparsed rest of a message plus the next chunk, and past the limit it closes the transport, so the call answered "Connection closed", every later call "Not connected", and the server shut down with nothing on stderr. Measured on premise (2026-11-22, BASIS 816): `GetWhereUsed` of a heavily used class answered 107,174 references, 154 million characters from SAP and a tool answer of 65.7 million; the server peaked at 1.37 GB, and with the SDK's client it exited (code 0) about a second after the client closed. The stdio transport (`BoundedStdioServerTransport`, server-runtime) writes no message longer than the client's buffer less 1 MiB, room for one read of the client (verified for Node, at most 65,536 bytes a chunk through libuv, measured on Linux, 8 MiB, and on Windows, 2026-11-23, Node v24.22.1: 20 MiB in 320 chunks of 65,536 bytes each; Python MCP over AnyIO, `StreamReader.read(65536)`; the TS SDK hosted on Bun, as Claude Code runs it, 262,144 bytes a chunk, measured on Bun 1.3.13; a client reading larger chunks needs a correspondingly lower `--stdio-message-limit`), so two messages written back to back never pass it either. Every frame is measured as written, a replacement included. A longer response is answered with the JSON-RPC error `InternalError` naming both sizes, and the server stays up for the next call; a response whose error answer is too long as well (an id longer than the room) is dropped with a stderr line; a longer notification is dropped with a stderr line in fixed words; a longer request of the server's fails on its side. Every stdio binary takes it; HTTP and SSE are unchanged.
- **`GetPackageContents`, `GetPackageTree` and `SearchSource`'s package walk list a subpackage once.** On premise the root node structure of a package with subpackages answers them in its own `TREE_CONTENT`, and the subpackages type node it lists answers them again (measured 2026-11-22, BASIS 816), so each subpackage was listed twice. A package's objects are now listed once by type and name (the name upper-cased, as the walk already reads subpackage names), in both walks (level by level and package by package). The rest of that package's answer is SAP's own, not the walk's: the package holds no other objects, the repository information system lists none in it or its subpackage (repository search, measured 2026-11-22), and its Views node (`VIEW/DV`) comes from SAP's stored package tree (`DWTREE`), whose entry SAP cannot load and answers as 'Error loading node:' (`CL_SEU_ADT_RES_REPO_STRUCTURE`, `create_tree_content`, message `SEU_ADT 101`). The walk now reports such a node as not loaded by SAP.
- **`SearchObject` was checked against SAP's own count; no change.** A mask that answered one row answers one row from SAP too: a raw GET of `/sap/bc/adt/repository/informationsystem/search?operation=quickSearch` with the same mask and `maxResults` answered one `adtcore:objectReference`, and a prefix one character shorter answered nine (on premise, 2026-11-22). A unit test now holds that every hit SAP answers is a row of the answer.

## [24.1.1] - 2026-11-21

### Fixed

- **Retry a stateless syntax check after a lost SAP session.** With `@mcp-abap-adt/connection` `^25.0.1`, the server's HTTP connection retries an ADT `checkruns` request once in a fresh SAP session when SAP rejects its CSRF token and the connector detects the session replacement. The same MCP call returns the check result or the relogon error. Operations under a lock remain bound to their original SAP session.

## [24.1.0] - 2026-11-20

### Added

- **A table's technical settings and the text elements are tools** ([#366](https://github.com/fr0ster/mcp-abap-adt/pull/366)), on onprem and cloud systems (a legacy system's discovery lists neither `/sap/bc/adt/ddic/db/settings` nor `/textelements`, recorded):
  - `GetTableSettings` reads a table's technical settings (data class, size category, buffering, storage and sharing type, load unit, translation, logging, the description; on the cloud also `is_writable_by_amdp`) at the version asked.
  - `UpdateTableSettings` writes the settings given and keeps the rest as read, in one call: it locks the settings, sends adt-clients' `patchMetadata` (one read and one PUT of the whole document), unlocks, and activates the table when `activate` (required) is true. An activation is judged by its messages: SAP stores a data class outside its value help and refuses it at activation (measured on both). On the cloud, `is_writable_by_amdp` true needs buffering `N`, logging off and no replacement object, or the activation answers SAP's DT 771 `E` message (Code and measured, cloud).
  - `GetTextElements` reads the text symbols, selection texts and list and column headings of a program, a function group or a class (a class has symbols only), in the object's original language.
  - `UpdateTextElements` writes each part given as its whole list (entries left out are deleted), under one lock of the text elements, and activates the object together with its text elements when `activate` (required) is true. On the cloud it writes a function group's and a class's; SAP's refusals (406 `SEDX_ADT/…`, `DS/512`) reach the answer as SAP gives them.
- **`ActivateObjects` (and `ActivateObjectLow`) takes the text elements as references:** `PROG/PX` is a program's text elements, or with `parentName` a function group's (sent at `/sap/bc/adt/textelements/functiongroups/{group}`), and `CLAS/OCX` a class's. A text elements write lands inactive beside its object, and an activation naming the object alone runs nothing (measured on premise); naming both activates both. Nothing is added to an activation that does not name them, and the class pool's `PROG/PX` entry of the inactive list is matched to the `CLAS/OCX` reference by its uri.
- **Compact: `TABLE_SETTINGS`, `PROGRAM_TEXT_ELEMENTS`, `FUNCTION_GROUP_TEXT_ELEMENTS` and `CLASS_TEXT_ELEMENTS`**, one operation per handler, as every compact type:
  - `HandlerGet` reads them (GetTableSettings; GetTextElements, every part the kind has).
  - `HandlerLock` / `HandlerUnlock` take the settings' own lock (`TABT`) and the text elements' own lock (`TEXT`); `LockObjectLow` / `UnlockObjectLow` take the same four kinds (`table_settings`, `program_text_elements`, `function_group_text_elements`, `class_text_elements`).
  - `HandlerUpdate` writes under the caller's `lock_handle`: `TABLE_SETTINGS` the settings given (adt-clients' `patchMetadata`: its read and its PUT), the text elements each of `symbols`, `selections`, `headings` given as its whole list; no lock, unlock or activation inside. The cloud writes no program's text elements.
  - `HandlerActivate` activates the three text elements types, each as its code; a table's settings are activated with the `TABLE`.
  - A stated legacy system refuses the four before any request.
- **`GetWhereUsed` (each `objects` entry, and `HandlerSystem`'s `where_used`) asks where-used of `PROG/PX`** with `container`, `program` or `function_group`: required with `PROG/PX`, refused beside any other type, before any request. SAP serves no where-used for `CLAS/OCX` and `TABL/DTT` (measured on both: "not supported", 0 results), so neither is a where-used type. **Migrating:** nothing for an existing call — `container` is new and optional; a call with `PROG/PX` names it.

### Changed

- **`@mcp-abap-adt/adt-clients` `^46.1.0`, `@mcp-abap-adt/adt-strategies` `^0.26.0`, `@mcp-abap-adt/interfaces-adt` `^30.1.0`**: the settings and text elements handlers, `patchMetadata`, the where-used `container`. The unused `@mcp-abap-adt/adt-clients-legacy` is no longer a dependency.
- A main type never stands for a sub-resource code (`PROG/PX`, `CLAS/OCX`, `TABL/DTT`): `CLAS` stays `CLAS/OC` in activation, and `PROG` stays absent from the cloud's activation.

## [24.0.2] - 2026-11-20

### Fixed

- **A run tool that waits re-reads an initial `NOT_STARTED` once, by long polling, for the run it has just started.** `RunUnitTest`, `RunCdsUnitTest`, `RunProgramUnitTest`, `RunFunctionGroupUnitTest`, `RunFunctionModuleUnitTest` and `RunAbapUnit` (with `wait` true or left out) answered `{ success, run_id, status: "NOT_STARTED" }` with no `finished` and no `run_result` once on the cloud system, right after the start. Code (cloud, 2026-11-20): the start (`CL_AUL_TEST_RUN->start_in_background`) runs the tests in a new task, waits 0.2 s and answers `201`, and the status (`CL_AUL_RUN_RESULT->get_status`) is `NOT_STARTED` until that task records its start time — the same answer SAP gives for a run id it does not know (measured on the cloud: an all-zero id answers `200` `NOT_STARTED`). The first status read answers at once, and the tools took its `NOT_STARTED` as final. After the tool's own start, a `NOT_STARTED` to the first read is now read once more with `withLongPolling=true`, as a `RUNNING` already was: SAP (`CL_AUL_REST_RUN_STATUS`) holds that read until the run is `FINISHED`, for up to 5 minutes, and the server adds no timer; a `NOT_STARTED` from the long-polled read is answered as before. The readers of a run id the caller passes in (`GetUnitTestResult`, and the library's `GetUnitTest`, `GetCdsUnitTest`, `GetCdsUnitTestResult`) keep answering `NOT_STARTED` at once, as SAP named it (`readGivenRun`; the run tools read through `readStartedRun`, `src/handlers/unit_test/shared/pollRun.ts`). The tool descriptions and the `wait` parameter say so; `src/__tests__/unit/unitTest/notStartedAfterStart.test.ts` covers both paths.

### Added

- **`npm run release:verify [-- <version>]` checks a release as it is published on npm** (`scripts/verify-registry.mjs`; [RELEASE.md](docs/deployment/RELEASE.md), step 7). The post-publish check was done by hand. For the eighteen packages of `scripts/publish-all.sh` at the version (default: the root `package.json`'s), it checks each with `npm view` — while any is not visible yet it says `not visible yet` with the count and exits `2`, and the caller runs it again (no wait or timer inside) —, installs them together into a fresh temporary directory outside the repository with `--ignore-scripts`, refuses a lockfile with a `"link": true` or a package not resolved from `https://registry.npmjs.org/`, reports the installed `adt-clients`, `adt-strategies` and `connection`, and runs every declared bin as `node <bin> --version`, which must answer exactly the version. Measured against the published 24.0.1: all eighteen installed, the twelve bins answer `24.0.1` (adt-clients 45.5.5, adt-strategies 0.23.5, connection 25.0.0). `src/__tests__/unit/release/verifyRegistry.test.ts` runs it against a fake npm, without the network.

### Changed

- **Every test runs on Node's own runner; Jest and lint-staged are gone** ([#361](https://github.com/fr0ster/mcp-abap-adt/pull/361)). The move made no production code change: every suite moved as a test-only change; the one edit under a package's `src` outside its `__tests__` is one comment in `src/lib/utils.ts` ("in tests"), no code. `jest`, `ts-jest`, `jest-util` and `@types/jest` leave the root and the six packages that named `@types/jest`; `jest.config.js`, `tools/npm-test.mjs` (the two-runner wrapper), the parity tool and the node:test list (`tools/node-test-files.json`) are deleted. `npm test` is `npm run test:build && node tools/run-tests.mjs --concurrency 2`; a package's own `npm test` passes `--root <package>/src`.
- **The runner selects its tests by a walk:** every `….test.ts` under a `__tests__` directory of the root `src` and of every package's `src`, found in plain string code (no glob), skipping `node_modules`, `dist`, `.test-build` and `__fixtures__` (`walkSources`, `tools/node-test-list.mjs`). The build, the coverage guard, the runs of their own and the live-run checks read the runner's selection. One guard, `src/__tests__/unit/runner/selection.test.ts`, holds it to git: the unit selection, the live files and the runs of their own together are `git ls-files '*.test.ts'`, and no tracked test lies outside a root's `__tests__`.
- **The pre-commit hook** (`.husky/pre-commit`) is `biome check --staged --diagnostic-level=error --no-errors-on-unmatched`, then `npm run build`, in place of lint-staged: it checks every staged file Biome reads and no longer rewrites them (lint-staged ran `biome check --write` on three globs); a file Biome refuses stops the commit. Biome reads each staged file as it is on disk, so a partly staged file is judged with its unstaged changes too.
- **The audit gates the whole tree again:** CI and the release run `npm audit --audit-level=moderate`, dev dependencies included (`--omit=dev` is gone): the picomatch advisory reached the tree only through Jest and lint-staged, and `npm audit` reports 0 vulnerabilities.
- The coverage guard's scan recognises node:test's functions and `liveSuite` only; the Jest-only checks (`failing`, `concurrent`) and their fixtures are gone.

## [24.0.1] - 2026-11-19

### Fixed

- **An activation or check message says where it stands** ([#351](https://github.com/fr0ster/mcp-abap-adt/issues/351), the follow-up of 2026-11-18). A class activated on SAP_BASIS 751 with a syntax error on source line 16 was refused with `messages: [{ type: "E", text, line: "1" }]`: the `line` attribute of a checklist message is the message's number in the list, not a source line, and the object SAP named was left out. Each message of an activation or a check now carries `type`, `text`, `object` (SAP's `objDescr`, e.g. `Class ZCL_AI_ACT_PROBE, Method GET_VALUE`), `uri` (the source the message points into), `position` (`{ line, column }` from the message's `href#start=LINE,COLUMN`, with `end: { line, column }` where SAP states `;end=`) and `code`, each where SAP states it. The 751 answer now reads `{ type: "E", text: "Field \"LV_UNDEFINED\" is unknown.", object: "Class ZCL_AI_ACT_PROBE, Method GET_VALUE", uri: "/sap/bc/adt/oo/classes/zcl_ai_act_probe/source/main", position: { line: 16, column: 15 }, line: "16" }`. This holds for a refusal of every tool that activates or checks (compact `HandlerActivate` and `HandlerCheckRun` included) and for a success's `messages`. A message whose href names no position (a domain's, a data element's) carries its `uri` alone; one with an empty href carries neither.
- **An activation run's messages** (`ActivateObjects` and `ActivateObjectLow` for a group, `HandlerGet` `activation_results`) keep `objectName` and `uri` for the run's object they are about, and add `object`, `code`, `position` and `source_uri`, the source `position` is in.
- `ActivateObjects` and `ActivateObjectLow` describe each message's fields; the user guide has a section on them ([Activation and check messages](docs/user-guide/README.md#activation-and-check-messages)).
- **A refusal's messages are answered from their own fields.** `@mcp-abap-adt/adt-strategies` 0.23.2 gives every activation and check message its `object`, `uri` (no fragment), `position` and `code`; a refused call's `messages` answer them as given. The server no longer matched a message's words against SAP's document to find where it stands (`locatedMessages`, removed): two messages with the same words keep their own positions, and a message stating no location gets none. **`line` is kept, deprecated, and now holds the real source line:** a refusal's `messages[].line` is `String(position.line)`, absent where the message has no position (a success's `messages` carry `position` alone, as before); `/utils`' `parseActivationResponse` keeps `line` and `column` (numbers, deprecated) as `position.line` and `position.column` (`ParsedActivationMessage`). **Migrating:** read `position?.line` and `position?.column`; `line` no longer carries the message's ordinal. `SourcePoint` and `SourcePosition` (`src/lib/sourceHref.ts`) are the library's `AdtSourcePoint` and `AdtSourcePosition`.
- **A check or an activation refused with a non-2xx status names where each message stands** (adt-strategies 0.23.5). A check run's report or an activation's checklist on a `400` gave one message of the refusal's words, its positions only in `raw_body`; its messages now carry `object`, `uri`, `position`, `code` and the deprecated `line` as on a `200`, for every check tool (`Check…`, compact `HandlerCheckRun`) and every activation (`src/__tests__/unit/refusedNon2xxPositions.test.ts`).
- **The first call after a long pause no longer fails with `403 CSRF token validation failed`** (or a LOCK's `SESSION_REPLACED`): SAP ended the server's idle ABAP user session after about 35–60 minutes (the credentials were still accepted). The server now keeps alive the server's long-lived connection to SAP, which holds its session (HTTP or RFC); fresh connections for background runs and long reads are not pinged: one timer per server ticks every `--session-keep-alive-minutes` (`MCP_SESSION_KEEP_ALIVE_MINUTES`, YAML `session-keep-alive-minutes`; default 10, `0` off), and a tick that finds no request in the stateful session on that connection since the previous one (stateless requests run in sessions of their own and do not count) sends one stateful discovery request (`GET /sap/bc/adt/discovery`) in the server's own session — over HTTP with the stateful session header and its context, over RFC on the persistent conversation; the connection's session mode is put back after. So the first ping comes 10–20 minutes after the last request in the stateful session. It starts when the connection logs on and stops when it is logged off, ended, spent or closed; it never opens a connection, never goes on an injected connection or before the first logon, and waits for a running tool call in the instance's one flow. The tick sends it once; a failure is a `debug` line with its status. The timer is `unref()`'d, re-armed only after its tick settled, and cleared at the server's close, which also ends the wait for a pending ping: **a named exception to "no timers in production"** (the owner, 2026-11-18). Every MCP binary (stdio, Streamable HTTP per pooled instance, SSE per stream, compact); the HTTP and SSE servers refuse an embedder's invalid `sessionKeepAliveMs` at construction.
- **`GetSqlQuery` sends a line of up to 255 characters as written** ([#363](https://github.com/fr0ster/mcp-abap-adt/issues/363), adt-clients 45.5.5). A query whose lines fit SAP's 255 characters was still broken into shorter lines, and SAP_BASIS 751 refuses a line break inside a statement (`400`); only a line whose code is over 255 characters is wrapped now, the rest sent as written (also `GetTableContents` and compact `HandlerGetData`, which send the same request).

### Changed

- **`ListTransports` and compact `HandlerSystem` `transports` list by user with SAP's query, with no saved search configuration** (the owner, 2026-11-18). One `GET /sap/bc/adt/cts/transportrequests?user=…&requestStatus=D&requestType=KWT` (`requestStatus=DR` with `modifiable_only: false`): `user` is the argument, else the session's login (the connection's `SAP_USERNAME` or the request's `x-sap-login`; never the responsible, since a request belongs to the login that created it), else, with no login stated, the user `systeminformation` names; upper case. With none of them the call is an error and no listing is sent. SAP selects the requests the user owns or holds a task in, workbench, customizing and transport of copies, and released ones from its default window of the last 14 days; the answer is every request SAP returns, with no filter of the server's. Until now the tool read the saved search configurations, ran up to five of them in batch envelopes, and kept only the requests the asked user owned and, by default, the modifiable ones: a system with no saved configuration (the ABAP cloud test system) was refused, another user's requests came only as far as the saved search reached, and a request whose task the user held was left out. No configuration is read or created. **Answer changes:** the answer is `{ success, count, transports }`; `searched_configurations` and `configurations_capped` are gone; `detail: 'full'` and `detail: 'raw'` answer the one listing document SAP sent (no longer several searches joined). **Migrating:** read neither removed field; an embedder calling with no `user` argument and no session identity (no login stated, and a system whose `systeminformation` names no user) passes `user`. The tool and parameter descriptions say so. The legacy binaries serve neither tool (`available_in: onprem, cloud`).
- **`@mcp-abap-adt/adt-clients` `^45.5.5`, `@mcp-abap-adt/adt-strategies` `^0.23.5`** (`@mcp-abap-adt/lib`; were `^45.5.2`, `^0.23.1`): the transport list's query form; each activation and check message's `object`, `uri`, `position` and `code`, also when SAP refuses with a non-2xx status; a SQL line of up to 255 characters sent as written.
- **The audit gates the production dependencies:** CI and the release run `npm audit --omit=dev --audit-level=moderate`. The dev dependencies are gated again once the tests leave Jest ([#361](https://github.com/fr0ster/mcp-abap-adt/issues/361)): GHSA-fc5q-39xc-vjpf (picomatch) was withdrawn on GitHub on 2026-11-18, but `npm audit` still reports it on this tree (npm advisory 1247710, measured 2026-11-18); it reaches the tree only through jest, jest-util and lint-staged, all dev only. `src/__tests__/unit/ci/workflowInventory.test.ts` pins the step in both workflows.
- The eighteen packages are at 24.0.1, every sibling range at `^24.0.1`.

## [24.0.0] - 2026-11-17

A major ([#346](https://github.com/fr0ster/mcp-abap-adt/pull/346)): what the compiler can check is checked by the compiler. A tool's arguments are a zod schema, which is both their type and the one check of a call; an entry carries its call, typed by that schema; every production source is free of type assertions, `any`, non-null `!`, suppression comments and regular expressions, every project compiles with `exactOptionalPropertyTypes`, and a gate keeps it so. Over MCP the tools list as in 23.1.0, except the arguments named below, the data tools, off unless enabled (below), and batch mode, now the compact binaries' alone (below); what changes is the TypeScript surface an embedder compiles against, and the answers to arguments that never reached a handler as declared. Every breaking item has its **Migrating:** note, and [the 24.0 migration note](docs/MIGRATION-24.0.md) collects them. The eighteen packages are all at 24.0.0, every sibling range at `^24.0.0`; the ADT dependencies move to `@mcp-abap-adt/adt-clients` 45.5, `@mcp-abap-adt/adt-strategies` 0.23 and `@mcp-abap-adt/interfaces-adt` 27.4, the connection to `@mcp-abap-adt/connection` 25 with `@mcp-abap-adt/interfaces-auth-sap` 4, `@mcp-abap-adt/interfaces-adt-connection` 5.1 and the optional `@mcp-abap-adt/sap-rfc-lite` 0.4, and the destination path to `@mcp-abap-adt/auth-broker` 5.1, `@mcp-abap-adt/auth-stores` 5.1 and `@mcp-abap-adt/interfaces-auth-broker` 1.4 (below). An RFC destination states its own address: see "Changed — breaking for an RFC destination".

### Changed — `CreateTransport`, `HandlerTransportCreate` and `HandlerCreate` `TRANSPORT` type the request's task

- **The task SAP creates with a request is typed in the same call.** SAP creates it Unclassified: `CL_CTS_ADT_RES_OBJ_RECORD` inserts it with `wi_trfunction = 'X'` (`Q` for a customizing request), read on both systems. On the cloud system, sorting and compressing such a task was refused with `SCTS_ADT_MSG 009`, "Task … is unclassified and cannot be edited" (measured 2026-11-16). The three now read the new request back for its task and give it the type `task_type`: `S` Development/Correction (the default), `R` Repair, or `X` to leave it as SAP created it, in which case no change is sent (`changetasktype`, adt-clients' `changeTaskType`). The answer adds `task_number` and `task_type`.
- **What SAP did is what the answer says.**
  - A refused create answers SAP's refusal as it came.
  - A refused read of the request, or a refused type change, answers the created request with SAP's words under `failures` and `task_type` `X`. A refused type change also carries `task_type_error`. A credential refusal fails the call. Nothing is retried.
  - A read that shows no task answers `task_number` and `task_type` `null`, with a note that the request exists and no type was applied; no change is sent. SAP's code rules this case out after a successful create.
- `HandlerCreate` `object_type: 'TRANSPORT'` takes `task_type` (`S`, `R`, `X`; `S` when absent), which it passes to `CreateTransport`; until now its argument list refused it before the create (`compact-modify/src/__tests__/createSingleCall.test.ts`).
- `CreateTransportTask`'s source comment no longer says the request's own task is typed at its creation (`src/handlers/transport/high/handleCreateTransportTask.ts`).

### Changed — breaking for a caller of batch mode in the full binaries: batch mode is the compact binaries'

- **The full binaries serve no batch mode.** `mcp-abap-adt`, `-http`, `-sse` and their `-ro` binaries no longer serve `BatchBegin`, `BatchEnd` and `BatchAnswers`; batch mode is the compact binaries' one tool, `HandlerBatch` (`action: 'begin' | 'end' | 'answers'`). `tools/batch-handlers.json` keeps its compact entries, 48 of them, each `set: 'compact'`. A full binary's tools carry no batch sentence: the sentence is appended only where the instance has a batch owner and serves `HandlerBatch` (an entry marked `communicationBatch`, `HandlerEntry.communicationBatch`), a registry's own tool alike. `batch_no_background` reads "the batch is sent at its end", and `--batch-keep-raw-parts` names `HandlerBatch` `answers` and `DebugBatchAnswers`. **Migrating:** use a compact binary's `HandlerBatch`, recording the compact tools (MIGRATION-24.0, "Callers of batch mode in the full binaries").
- **`DebugBatchAnswers`** (the full binaries' debug group) reads the debugger batch's answers, which `DebugBatchBegin` / `DebugBatchEnd` left for `BatchAnswers`: `number` or `numbers`, on no connection, the same answers as compact `HandlerDebugBatch` `action: 'answers'`, whose description takes its words. **Migrating:** read them with `DebugBatchAnswers` (MIGRATION-24.0, "Callers of the debugger batch in the full binaries").
- **The transport creates are not recorded.** `HandlerTransportCreate` and `HandlerCreate` `object_type: 'TRANSPORT'` read the new request and type its task from the create's answer, and one envelope cannot hold a request built from another's answer: they leave the table (with the full set's `CreateTransport` and `CreateTransportTask`), and in batch mode each is refused `batch_not_recordable`, takes no number and sends nothing (`src/__tests__/unit/batch/transportCreates.test.ts`).
- **Embedders:** `BatchHandlersGroup`, `batchToolEntries` (`@mcp-abap-adt/lib/handlers`) and `handleBatchBegin`, `handleBatchEnd`, `handleBatchAnswers` are removed; `DebugBatchHandlersGroup` serves `DebugBatchAnswers`. **Migrating:** MIGRATION-24.0, "Embedders: `BatchHandlersGroup` is removed".

### Changed — a read in a session SAP replaced keeps its answer

- **`DebugStop` drops a held debuggee whose connection is spent.** A spent connection is one whose release (`stepContinue`) answered the connection's own session error (`sessionError` `ADT_NOT_CONNECTED` or `ADT_SESSION_REPLACED`) or was marked `sessionLost`, read from those typed fields alone. Its SAP session is gone, and SAP's logoff of it freed what it held, so the stop takes the connection out without a request and reports the failed release as a note (no debt). The stop completes and a new debug session can start. Until now such a stop kept the failure: every later `DebugStop` retried on the same spent connection, and no start was accepted until the instance closed. Any other failure of the release stays a failure (`src/lib/debugger/DebugSession.ts`, `cleanupLocked`).
- **The spent-connection rule covers every release** (one helper, `spentBy`, reads `sessionError` `ADT_NOT_CONNECTED` or `ADT_SESSION_REPLACED`, or `sessionLost`, from the typed verdict).
  - **The debug session's other releases:** a release an earlier stop owed, a debuggee caught during the stop, and an attach overtaken by a newer generation. Each is dropped without a request and owed no more.
  - **The AMDP stop:** a cancel, a breakpoint clear, a release or the stop on a spent commands connection drops both connections, and the stop completes, during a dispose too; the one-request path's stop does the same, and the compact `stop` operation answers the spent failure as it came and drops the session with both connections. `AmdpSessionPorts` gains a required `dropConnection` (exported, `/debugger`). **Migrating:** an embedder's own AMDP ports add it, sending nothing for the session that ended (MIGRATION-24.0).
  - **A write's unlock (`withLock`):** on a spent connection, `cleanup` says the lock went with its SAP session (`LOCK_WENT_WITH_SESSION_WORDS`), with no `left_locked` and no `lock_handle`.
  - **Compact `HandlerUnlock`:** on a spent connection it answers `unlocked: false` with those words and releases the handle from the instance's held locks.
  - `spentBy` and `LOCK_WENT_WITH_SESSION_WORDS` are exported from `/compact-shared`, and `unlockObject` takes an optional `onFailure` that hears the typed verdict.
  - Every other failure stays a failure.
- **`@mcp-abap-adt/adt-clients` `^45.4.0`, `@mcp-abap-adt/adt-strategies` `^0.22.3`, `@mcp-abap-adt/interfaces-adt` `^27.3.0`** (`@mcp-abap-adt/lib`, `server-runtime`, `compact-modify`; were `^45.3.0`, `^0.22.2`, `^27.2.0`): a failed answer's `IAdtError` carries the connection's session error code (`sessionError`: `ADT_NOT_CONNECTED`, `ADT_SESSION_REPLACED`) and the replacement mark (`sessionLost`), and a result carries `sessionLost`. They are read from these fields, never from a message. `ADT_CONNECTION_CAUSES` lists `EPIPE`, so a request on a connection already made that the system cut while it was written answers `no_connection (EPIPE)` too.
- **`@mcp-abap-adt/connection` `^23.0.0`, `@mcp-abap-adt/interfaces-adt-connection` `^4.2.0`** (`@mcp-abap-adt/lib`, `server-runtime`; were `^22.0.1`, `^4.1.0`) ([#354](https://github.com/fr0ster/mcp-abap-adt/issues/354)): a stateless request whose answer shows the SAP session replaced (an idled-out session) now gets SAP's answer, marked `sessionLost`, instead of the connection's `ADT_SESSION_REPLACED`. The tool call answers what SAP answered. As before, the connection is spent (its replacing session logged off, nothing sent again), and the next call logs on again on a new connection: on stdio and on every instance of Streamable HTTP and SSE (`getConnection` replaces a connection that is no longer connected). A stateful request, which a lock is taken and released in, still rejects `ADT_SESSION_REPLACED`.

### Changed — breaking for a caller of `GetSqlQuery`, `GetTableContents` and compact `HandlerGetData`: off by default

- **The data tools are off unless enabled.** `GetSqlQuery` (a freestyle ABAP SQL `SELECT`), `GetTableContents` (a table's or CDS view's rows) and their compact form `HandlerGetData` read business data through ADT's data preview. Every binary — full, `-ro`, compact and compact `-ro`, over stdio, Streamable HTTP and SSE — leaves them out unless it is started with `--enable-data-tools`, `MCP_ENABLE_DATA_TOOLS=true` or `enable-data-tools: true` in its `--conf` file: one shared row in every binary's table, read CLI over the environment over YAML, default `false`, a value other than empty, null, `true` or `false` refused at startup (an empty value or YAML null counts as not given, as for every row, and the next source decides), a destination's `.env` not read for it. On Streamable HTTP and SSE it is a start parameter of the server; no request header turns it on. Without it the tools are absent: not in `tools/list`, and a call is answered as an unknown tool. The reason is SAP's API Policy FAQ v1.3 (June 2026), Q33, informational and non-binding ([PDF](https://d.dam.sap.com/x/UL9AiqH/SAP_API_Policy_FAQ_v1.3_June.pdf)): ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems. Whether to enable them is the customer's decision. Other tools that can reach business data (the debugger's variable reads and AMDP table preview, memory snapshots, dumps, the gateway error log, traces, the class and program runs) are served as before; the README names them. **Migrating:** start each binary that must serve them with the flag in one of its forms (MIGRATION-24.0, "Callers of `GetSqlQuery`, `GetTableContents` and `HandlerGetData`: off unless enabled").
- **Every binary's help** names the data tools in its TOOLS section and the flag under `DATA TOOLS`, with the FAQ and the customer's decision; the tool pages list the three tools marked opt-in, and the twelve registry manifests name `MCP_ENABLE_DATA_TOOLS`.
- **Hard mode** (the live tests) starts every binary with `--enable-data-tools`; a run against an HTTP server already running serves the data tools only if that server was started with it.

### Changed — breaking for an embedder of the handler groups and the tool sets: the data tools are opt-in

- **The data tools have groups of their own.** `GetSqlQuery` leaves `SystemHandlersGroup` and `GetTableContents` leaves `ReadOnlyHandlersGroup` for the new `DataHandlersGroup` (`@mcp-abap-adt/lib/handlers`); `HandlerGetData` leaves `compactReadOnlyEntries` and so `CompactReadOnlyHandlersGroup` for the new `compactDataEntries` and `CompactDataHandlersGroup` (`@mcp-abap-adt/compact-readonly-entries`). The handlers and `READ_DEFINITIONS` are exported as before. **Migrating:** add `DataHandlersGroup` or `CompactDataHandlersGroup` where you serve the data tools.
- **`EmbeddableMcpServer`** takes `data` in `exposition`, not in the default `['readonly', 'high']`; **`HandlerExporter`** takes `includeData`, read as `=== true` (its other `include…` options stay on unless `false`). `HandlerSet` and `registryForExposition` / `expositionGroups` take `data`. **Migrating:** `exposition: [..., 'data']` or `includeData: true` to serve them.
- **The tool sets take what is served.** `ToolSet.groups(context, transport, served)`, `registryOf(toolSet, transport, served)` and `streamableHttpSurface(toolSet, served)` take a required `ServedTools` (`{ dataTools: boolean }`, `@mcp-abap-adt/lib/tool-set`); `CompactHalves` gains `data` and `compactReadOnlyToolSetOf` takes `{ readOnly, data }` (`CompactReadOnlyHalf`). `IServerConfig` gains `enableDataTools`; `@mcp-abap-adt/lib/config` exports `ENABLE_DATA_TOOLS_ROW` and its three names. **Migrating:** pass `{ dataTools: config.enableDataTools === true }` where you build a set's registry, and the compact sets' `data` builder.

### Removed — breaking for an embedder: options read by nothing

- **`EmbeddableMcpServer`'s `exposition: ['compact']`** built nothing (the default registry has no compact branch): `compact` leaves the type. **Migrating:** the compact binaries serve the compact tools, or an embedder registers the compact handler groups (`CompactReadOnlyHandlersGroup`, `CompactModifyHandlersGroup`) on its server; `HandlerExporter` serves the full tools only.
- **`IAdtSystemContext.client`** was read by nothing, and the `systemContext` option's doc named `isLegacy`, which the type never had. **Migrating:** drop `client`; the connection's client is the connection's setting.
- **`ConnectionContext.sessionId` (required) and `metadata`** were read by nothing; `EmbeddableMcpServer`, `StdioServer` and `headerContext` stop setting them. **Migrating:** drop both from a connection context.
- **`setSystemContext`** (`@mcp-abap-adt/lib/utils`): the module-global setter of one system context for the whole process; the system context is per instance. **Migrating:** state `systemContext` on the server's options; without a server, the configuration (`SAP_RESPONSIBLE`, `SAP_MASTER_SYSTEM`, `SAP_LANGUAGE`).
- **`RouteRegistrationOptions.addJsonMiddleware`** was ignored by `StreamableHttpServer` and `SseServer`. **Migrating:** drop it (`RouteRegistrationOptions` holds no option today).

### Changed — breaking for a start: nothing stated is ignored

- **A flag's value follows `=`; `--flag false` is refused** (every binary, every flag): a flag followed by a separate `false` turned the flag on and left the word unread — `--auth-debug false` turned on auth debugging, `--unsafe false` session writes, `--http-enable-dns-protection false` the protection. A flag is `--flag` (true) or `--flag=true|false`; `--flag false` and `--flag true` in two words stop the start, naming `--flag=false` (`--flag=true`). The help shows `--flag[=true|false]`. **Migrating:** write `--flag=false`, or leave the flag out (MIGRATION-24.0, "Starts: nothing stated is ignored").
- **An unknown argument, a positional, a parameter given twice and an unknown YAML key are refused** (every binary): each was read by nothing — `--port=3000 --port=4000` listened on 3000, YAML `system_type` (for `system-type`) or `http.json_response` left the value at its default. The start ends naming the argument or the dotted key, and the parameter a close misspelling may mean (`refuseUnreadArguments`, exported from `@mcp-abap-adt/lib/config`; `readStartupConfig` calls it). **Migrating:** correct the name, drop the extra value.
- **A YAML section or value of the wrong shape is refused, naming its key** (every binary, every section a table reads: `http`, `sse`, `<transport>.tls`, `restrictions`): a section given as a list or a value was skipped by the key scan and read as absent — `http: [{enable-dns-protection: true, allowed-hosts: [...]}]` started with DNS-rebinding protection off. It stops the start now (`Config file key "http" is a list: it must be a mapping of its keys (…)`), and so does a list or a mapping where a key takes one value (it was read through its text: `[a, b]` as `a,b`) and a mapping, or a list item that is a list or a mapping, where a key takes a list. YAML `null` and an empty value still count as not given (`server-runtime/src/{http,sse,stdio}/__tests__/config/yamlShapes.test.ts`). **Migrating:** write each section as a mapping of its keys (MIGRATION-24.0, "Starts: nothing stated is ignored").
- **`--http-json-response=false` is honoured** (`MCP_HTTP_ENABLE_JSON_RESPONSE=false`, YAML `http.json-response: false`): the HTTP launcher passed a stated `false` on as "not given", and the server's default, JSON responses, answered. A stated `false` gives SSE streams now; absent, JSON as before.
- **Incomplete DNS-rebinding settings are refused**, by the HTTP and SSE launchers at start and by the `StreamableHttpServer` and `SseServer` constructors (`DnsRebindingSettingsRefusal`): allowed hosts or origins without the protection enabled were checked by nothing, and the protection enabled without a list let every request through. Each combination is refused naming the forms used (`--http-allowed-hosts without --http-enable-dns-protection: …`); `checkDnsRebinding` enabled with no list answers `403` (fails closed). `incompleteDnsRebindingWords` and `refuseIncompleteDnsRebinding` are exported from `@mcp-abap-adt/lib/http-transport`. **Migrating:** state the protection and its lists together, or neither.
- **A server's `systemType` reaches every connection it builds**, and its `logger` too (`EmbeddableMcpServer`, `BaseMcpServer`): the logon, a leftover session taken up at the start and a leftover's logoff were built with no kind, so the factory read `SAP_SYSTEM_TYPE` alone — refused `system_type_required` when it was unset, or built another kind than the server listed when it said another — and with no logger. The runtime file's identity took its kind from the environment the same way. They take the server's kind now (`systemType`, else `SAP_SYSTEM_TYPE` when the option is absent, else `system_type_required`), and the server's logger. `sessionIdentity` (`@mcp-abap-adt/lib`'s leftover sessions) takes the kind as an optional fourth argument.
- **A fresh connection from the host's `freshConnection` takes the kind of the connection it is fresh for:** the long call's own connection, a background run's, the debugger's and `DeletePackage`'s `force_new_connection` were declared no kind and read `SAP_SYSTEM_TYPE` when they ran; they run on the server's kind now (`openFreshConnection`).
- **No launcher writes `process.env`; the server classes take `systemType`.** `mcp-abap-adt-http` and `mcp-abap-adt-sse` wrote `SAP_SYSTEM_TYPE` into the process environment, and `mcp-abap-adt` copied the destination's env file's `SAP_CONNECTION_TYPE` and `SAP_SYSTEM_TYPE` into it and then wrote the values it resolved: the connector and the tool filter read the kind from there. Each launcher passes what it resolved now — the system type to `StdioServer`, `StreamableHttpServer` and `SseServer` (new option `systemType`, handed to every per-request and per-stream instance), the connection type with the destination's settings — and the env file is read as a file (`readEnvFileContext`, `withEnvFileContext`; `hydrateSystemContextFromEnvFile` is removed). A source guard (`noProcessEnvWrites.test.ts`) refuses every write to `process.env` in production sources. **Migrating:** code in the same process that read `SAP_SYSTEM_TYPE` or `SAP_CONNECTION_TYPE` after a launcher started no longer finds the launcher's values there; an embedder of the server classes passes `systemType`; `hydrateSystemContextFromEnvFile` → `readEnvFileContext` (MIGRATION-24.0).
- **`@mcp-abap-adt/lib/utils`' builders take the kind:** `setConfigOverride(config, kind?)` and `getManagedConnection(kind?)` built with no kind (`SAP_SYSTEM_TYPE` alone), cached by the settings' signature alone, and rebuilt after `invalidateConnectionCache` from whatever the environment said then. The kind is kept with the configuration, the cache key is the signature and the kind, a configured connection asked for another kind is refused (`The configured connection is built for onprem; cloud was asked for`), and a rebuild keeps the configured kind; without one, `SAP_SYSTEM_TYPE` answers as before.
- **Contradictory stdio destinations are refused:** `--env` with `--env-path` (or `MCP_ENV_PATH`) — the path won and the name was ignored — and `--mcp` with an env file — `--mcp` was served and the file's credentials and URL ignored, while its system and connection types still counted. Each stops the start naming both forms used. **Migrating:** give one of them.
- **Streamable HTTP and SSE take request values from headers only:** a request without `x-sap-responsible`, `x-sap-master-system` or `x-sap-debug-*` was answered by the process's `SAP_RESPONSIBLE`, `SAP_MASTER_SYSTEM` and `SAP_DEBUG_*` — every request of every user got the same values. `requestContextFromHeaders` states every key now (an absent header as `undefined`), so none of them is read there; the login (`x-sap-login`) and the connection's parameters still fill the responsible. stdio keeps its environment reading. **Migrating:** send the headers.
- **`EmbeddableMcpServer`'s `exposition` and `readOnlyDedupStrategy` beside `handlersRegistry` are a type error:** they shape only the default registry, which a given registry replaces, so beside one they did nothing. `EmbeddableMcpServerOptions` is a union of the two shapes (`EmbeddableMcpServerBaseOptions` holds the rest). **Migrating:** drop them beside `handlersRegistry`.
- **`EmbeddableMcpServer`'s `systemContext` is per instance:** it merged into the module-global system context, so a second instance in the process overwrote the first's responsible and master system (and every other user of the process saw them). Each instance enters its own for its calls now, where the request states none; the process context is not touched. It reaches every path, a connection the host injected included: the rules read its `responsible` and `masterSystem` when the system has no `systeminformation` (before, such an instance got `system_user_unknown` with no other user stated), and it names a background run's caller (`responsible-rules/src/__tests__/instanceSystemContextRules.test.ts`, `src/__tests__/unit/embeddable/instanceSystemContext.test.ts`).
- **`HandlerExporter`'s `logger` reaches the handlers `getHandlerEntries()` hands out:** they ran with the embedder's context logger whatever the option said. Absent, the embedder's context logger stays.
- **The run tools of a `createRegistry()` registry take `background` on a server with background runs:** measured on the stand-in, `EmbeddableMcpServer({ handlersRegistry: exporter.createRegistry(), backgroundRuns })` listed `SearchSource` with `background` and `RuntimeRunClass` without — the exporter stripped it from the run group every path used. The hosting server now runs them as its own run tools (served with its background runs; without them, `background: true` refused in words); a plain registration and `getHandlerEntries()` still hand them out without it.
- **`HandlerExporter`'s `systemType` doc says where it applies:** it said "on a server instance it overrides `SAP_SYSTEM_TYPE`"; a `createRegistry()` registry on a server runs in that server's contexts — its `systemType`, resolver, rules and logger — and the exporter's options apply only to its own paths (`getHandlerEntries()`, plain registration). Behaviour unchanged.
- **A contradicting recorded kind is refused** (`HandlerExporter`): a connection `createAbapConnection` built for one kind, handed to a handler `getHandlerEntries()` gave out (or a plain registration) whose exporter states the other, ran silently on the recorded kind. It is refused now, before the handler runs: the new code `system_type_conflict`, in words naming both kinds. **Migrating:** state the kind the connection was built for, or none.
- **`--tls-ca` says what it does** (`MCP_TLS_CA`, YAML `<transport>.tls.ca`; help and docs only, behaviour unchanged): intermediate CA certificate(s) the server sends with its own certificate, completing the chain clients verify (measured: given the intermediate, the server sends leaf and intermediate; given a root CA, only the leaf). It is not a trust store for clients: no client certificate is requested.
- **`host`, `port` and `tls` beside `app` are refused** at construction of `StreamableHttpServer` and `SseServer` (`ListenerOptionsRefusal`), naming the ones given: they configure the server's own listener and were read by nothing when routes go on the embedder's `app`. **Migrating:** drop them beside `app`.
- **An embedder's `breakpointConflict` beats `SAP_DEBUG_BREAKPOINT_CONFLICT`:** the order was the request scope, the environment, then the option; it is the request scope (a header, a destination's `.env`), the option, then — on stdio only — the environment.

### Changed — breaking for an RFC destination

- **An RFC destination states its address, its client and its logon language, and no URL.** The address is an application server (`SAP_ASHOST` and `SAP_SYSNR`) or a message server (`SAP_MSHOST` with `SAP_MSSERV` or `SAP_SYSID`, or both, and `SAP_GROUP`); `SAP_SAPROUTER` goes with either; `SAP_CLIENT` and `SAP_LANGUAGE` are required. Nothing is derived from a URL — no host from `SAP_URL`, no system number from its port (`80NN` → `NN` is gone), and `SAP_SYSNR` is read from the `.env` like the rest — and nothing has a default: no client `000`, no language `EN`, no group `PUBLIC`. **Migrating:** remove `SAP_URL`; add `SAP_ASHOST` (the host of the URL), `SAP_SYSNR` (the two digits of its port, or the `SAP_SYSNR` you had in the environment), `SAP_CLIENT` and `SAP_LANGUAGE` if you relied on the defaults, `SAP_GROUP` if you relied on `PUBLIC` (MIGRATION-24.0, "RFC destinations: the address is stated").
- **Every source, one precedence.** Each of the nine keys — `ashost`, `sysnr`, `mshost`, `msserv`, `sysid`, `group`, `saprouter`, `client`, `language` — is a CLI option (`--ashost`, …, `--client`, `--language` are new), an environment variable and a YAML key, read in one order: the CLI, then the process's own environment, then the destination's `.env` (then a service key's fallback), then YAML; trimmed, a blank value unset.
- **A destination's `.env` no longer feeds the process environment** for the client, the language or the RFC address: only `SAP_CONNECTION_TYPE` and `SAP_SYSTEM_TYPE` join it. The master language of created objects is the destination's `SAP_LANGUAGE` in effect, and two destinations in one process keep their own values.
- **An object created in another master language over RFC gets that language** (`@mcp-abap-adt/connection` 20.1): a create whose `master_language` differs from the destination's `SAP_LANGUAGE` runs on an RFC conversation of its own, logged on in that language, and the object is created in it, as over HTTP. The language must be one the system offers for logon.
- **Refused at startup, before any connection opens, naming keys and never a value:** an HTTP destination stating an RFC address key (`SAP_SAPROUTER` included); an RFC destination stating `SAP_URL` (or `XSUAA_MCP_URL`) in its own `.env` — a service key's URL is not read over RFC, and the process environment's `SAP_URL` never; keys of both addresses; no address; an incomplete one; no `SAP_CLIENT` or `SAP_LANGUAGE`; ABAP Cloud over RFC; a client certificate over RFC. The first failing step answers, naming every faulty key of it. The connection type is decided before the settings are read.
- **The HTTP and SSE binaries** refuse `--ashost`, `--sysnr`, `--client`, `--language` and their YAML keys as stdio-only, beside the message-server options.
- **Over RFC the start summary shows the address** where it shows the URL over HTTP.

### Changed — breaking for an embedder: the RFC address and `getBaseUrl()`

- **`ISapConfig` (`SapConfig`) is a union by `connectionType`** (`@mcp-abap-adt/interfaces-auth-sap` 4, `@mcp-abap-adt/connection` 20): `ISapHttpConfig` carries the `url` (an absent `connectionType` is HTTP), `ISapRfcConfig` one address, `client` and `language`, and no `url`. **Migrating:** narrow on `connectionType` before reading `url`; build a config inside the branch that narrowed it, as a literal of its shape, omitting a key that does not belong — never setting it to `undefined` —, with no cast and no spread of the other shape. An embedder that reads its configuration from outside the type system validates it before it builds one.
- **`IAbapConnection.getBaseUrl()` answers `string | undefined`** (`@mcp-abap-adt/interfaces-adt-connection` 4): `undefined` over RFC. The server's forwarders pass it through, typed. **Migrating:** a caller narrows.
- **`BackgroundRunCaller` is `{ system, client, user }`** (`url` is gone): a destination's system is its system key; an injected connection that answers a URL is `["http", <URL>, ""]`, one that answers none takes the new `EmbeddableMcpServerOptions.system`, and without it background runs are refused (`background_runs_unavailable`, fixed words naming `system`). A run on a fresh connection keeps the identity computed from the injected one. **Migrating:** a store keyed by the caller keys by `system`; an embedder with an RFC connection states `system`.
- **The system key is per wire:** HTTP `["http", <URL>, <client>]`, RFC `["rfc", ashost, sysnr, mshost, msserv, sysid, group, saprouter, client]`; it keys the header pairs, the system information and the background runs.
- **`GetServiceBindingPreviewUrl` over RFC** answers `service_url`, `metadata_url` and `preview_url` as paths and query (a service URL the system answered absolute is kept), with `origin: 'unknown'` and a note to prefix the system's HTTP origin.
- **`credentialFromSapConfig` refuses a client certificate on an RFC config** before any provider is built; `credentialFromHeaders` answers an `ISapHttpConfig`.
- **`@mcp-abap-adt/lib/config`:** `applyMessageServerFields`, `MESSAGE_SERVER_ENV`, `MESSAGE_SERVER_FIELDS`, `MessageServerField` and `rfcAddressRefusalOf` are removed (`RfcAddressRefusal` and `rfcAddressRefusalFor` with them); `DESTINATION_KEYS`, `DESTINATION_KEY_ENV`, `RFC_ADDRESS_KEYS`, `checkDestinationStatement`, `rfcConfigOf`, `destinationAddressWords` and `destinationAddressHint` are new. `@mcp-abap-adt/core` keeps 19.1.0's `MESSAGE_SERVER_ROWS` (the message server's five rows) and `effectiveMessageServer`, which the launcher no longer calls. **Migrating:** read the keys with the new list; check a destination with `checkDestinationStatement`.
- **`IAuthBrokerFactoryConfig`** takes `destinationKeys` (`{ overMeans, underMeans }`) and `systemType` where it took `mshost`, …, `saprouter`; `DestinationSystemContext` carries `masterLanguage`.

### Changed — breaking for an embedder that defines, registers or calls tools (`@mcp-abap-adt/lib/handlers`)

- **A tool definition's `inputSchema` is a zod object.** `ToolDefinition<S extends z.ZodObject>` (and `VariantToolDefinition.inputSchema`) take a `z.object({ … })`, its descriptions written with `.describe`; 23.x typed it `any` and its tools held a JSON Schema. The listed JSON Schema is derived from it (`z.toJSONSchema`), and a test compares every tool's listing with a fixture captured before the change: identical, except the arguments named under Fixed. **Migrating:** write your definitions' schemas in zod (`zod` 4, already a dependency).
- **An entry carries its call.** `HandlerEntry<R>` is `{ toolDefinition, call(context, args), connectionless? }`; `handler` is gone. `call` takes the call's context and its arguments (`ToolArgs`, `Readonly<Record<string, unknown>>`), parses them with the definition's schema and runs the handler on the typed result. `connectionless`, when a function, takes `ToolArgs`. **Migrating:** call `entry.call(context, args)` where you called `entry.handler(context, args)` or `callInItsForm(…)`.
- **`defineTool(definition, handler)` types the handler by the schema:** the handler takes `(context, z.output<typeof definition.inputSchema>)`, and the entry answers what the handler answers (`HandlerEntry<R>`). Arguments that do not parse are refused — `Input validation error: Invalid arguments for tool <Tool>: <issue> at <path>`, the SDK's words, thrown as an `Error` — and the handler does not run. Over MCP the SDK has refused them already with the same schema; a direct `entry.call` (an embedder's, `HandlerExporter.getHandlerEntries()`) is refused now where 23.x ran the handler on whatever it was given. **Migrating:** build entries with `defineTool`; pass a direct call the arguments the schema declares.
- **`registerTool(server, entry)`.** `IHandlersRegistry.registerTool` (and `CompositeHandlersRegistry`) takes the entry, where it took `(server, toolName, toolDefinition, handler)`. **Migrating:** `registry.registerTool(server, defineTool(definition, handler))`.
- **Removed:** `ContextHandler`, `ArgsOnlyHandler`, `ToolHandler`, `isArgsOnly`, `callInItsForm`, `InGroupContext` and `ArgsOf` (from `@mcp-abap-adt/lib` and `@mcp-abap-adt/lib/handlers`); the args-only handler form and the group-context swap with them. Every handler takes `(context, args)`. **Migrating:** an args-only handler `(args) => handleX(ctx, args)` becomes `(context, args) => handleX(context, args)`.
- **The exported handlers take typed arguments.** `handleGetTypeInfo`, `handleDescribeByList`, `handleGetObjectNodeFromCache`, `handleGetEnhancements`, `handleGetEnhancementImpl`, `handleGetEnhancementSpot` and `handleGetIncludesList` took `args: any`; each takes its schema's output or its declared interface now, as every other handler did. **Migrating:** a direct call with an argument the tool does not declare, or of another type, no longer compiles — pass what the schema declares.
- **`@mcp-abap-adt/lib/compact-shared` exports `DETAIL_SHAPE`** (a zod field) where it exported `DETAIL_PROPERTY` (a JSON Schema property). **Migrating:** spread `DETAIL_SHAPE` into a `z.object`.

### Changed — breaking for an embedder: exact optional types, typed answers, `IAbapConnection` 5

Every TypeScript project of the repository compiles with `exactOptionalPropertyTypes`: an optional property no longer hides an `undefined` its type does not declare. The exported changes, each checked against the `.d.ts` of the package export entries:

- **Handler arguments are their schema's output.** The `args` type of every handler that `@mcp-abap-adt/lib/handlers`, `/handlers/read` and `/handlers/write` export is `z.output<typeof TOOL_DEFINITION.inputSchema>`; `ScheduleProfilerTraceArgs` (`/handlers/write`) is one of them. An optional field reads `?: T | undefined`, which widens what a caller may pass. It narrows for a direct caller: a field with a schema default is present in the output, so a direct call gives it (`CreatePackage`'s `package_type` and `detail`, `GetTableContents`' `detail`), and a field the schema types as an enum takes the enum where the hand-written type took `string` (the check wrappers' `version`, the codes of `object_type`). A handler's fallbacks and re-checks for values its schema refuses are gone (owner's decision (a)): `GetObjectStructure`'s `object_type` / `object_name` fallback, `HandlerGet`'s unknown-part paths, the `IncludesListArgs` widening; a value outside the schema is refused by the tool's entry, before anything is sent. **Migrating:** parse raw arguments with the tool's schema first, or call the tool's entry (`entry.call`) (MIGRATION-24.0, "Embedders: a handler takes its schema's output").
- **A handler answers a tool result.** `HandlerEntry<R extends ToolResultLike = ToolResultLike>` (`@mcp-abap-adt/lib`, `/handlers`), and `defineTool`'s `R` is constrained the same: a handler that answers something other than `{ isError?, content? }` no longer compiles. `ToolResultLike` and `ToolContentItem` are new exports of `@mcp-abap-adt/lib` and `/handlers`. `dispatchCompact` (`/compact-shared`), `handleCreateOnly`, `handleUpdateUnderLock`, `handleDeleteOnly` (`/handlers/write`) and `handleDeletionCheck` (`/handlers/read`) answer `Promise<ToolResultLike>` where they answered `Promise<unknown>`. **Migrating:** a caller that read their answer as `unknown` reads `isError` and `content` directly.
- **New exports of `/compact-shared`:** the halves of the three split schema builders, `compactActivateSchemaWithNamesFor`, `compactActivateSchemaWithoutNamesFor`, `compactGetSchemaWithNamesFor`, `compactGetSchemaWithoutNamesFor`, `handlerGetDataWithSqlDefinition` and `handlerGetDataWithoutSqlDefinition`. `compactActivateSchemaFor`, `compactGetSchemaFor` and `handlerGetDataDefinition` keep their names and signatures. No listed schema changes.
- **New exports of `/handlers/read`:** `SERVICE_BINDING_NAME_REQUIRED`, `SERVICE_DEFINITION_NAME_REQUIRED` and `PACKAGE_NAME_REQUIRED`, the words `ValidateServiceBinding` refuses a missing name in.
- **New export of `/state`:** `stateIdleMinutesOf(value, name)`, the idle bound checked from a caller's number (`parseStateIdleMinutes` reads a written one, as before).
- **`DebugSessionPorts` and `AmdpSessionPorts` (`/debugger`) take an optional `headersOf(origin)`**, the header port of the bound origin; without it a session sends the default pairs.
- **Contracts a caller fills from a possibly absent value widen** (`?: T | undefined`; absent and `undefined` mean the same to every reader):
  - `@mcp-abap-adt/lib`: `HandlerContext.logger`, `BatchAnswer.raw`, `HandlerExporterOptions.logger`, the `BaseMcpServer` options' `systemType` and `stateIdleMinutes`, every optional field of `IServerConfig`;
  - `/debugger`: `BreakpointTarget.include` and `parent_name`, `StopView.stackError`, `settings` and `settingsError`, `DebugStartOptions.run`, `PlaceReading.address`;
  - `/utils`: `IAdtSystemContext.masterSystem`, `responsible` and `masterLanguage`, `AuthDisplayConfig.sapClient`, `username`, `password` and `jwtToken`;
  - `/request-context`: `RequestContext.masterLanguage`, `responsible`, `login` and `masterSystem`, `ResolvedSystemContext.responsible` and `masterSystem` (and so `SystemContextResolver`);
  - `/state`: `InstanceStateOptions.idleMinutes`;
  - `@mcp-abap-adt/server-runtime`: every optional field of `CoreConfig` (`/stdio/server`), `HttpConfig` and `StreamableHttpServerOptions` (`/http/server`), `SseConfig` and `SseServerOptions` (`/sse/server`), and `DestinationFailureOptions` (`/auth`).
- **Typed where the `unknown` audit found typed values** (its reading of containers): `ConnectionContext.metadata` (`@mcp-abap-adt/lib`, `/embeddable`) is `Record<string, string>`; `Parameter.parse` (`/config`) and `parseStateIdleMinutes` (`/state`) take the checked value as `JsonValue` — a YAML value read as JSON writes it, so a timestamp (a `Date` to the YAML parser) reaches a parameter's reader as its ISO text; `/debugger`'s `heldStateHandle` and `startedExtra` answer the new `DebugExtra`, `debugAnswer` is `debugAnswer<T, P, F = T>(args, work, terse, full?, extraOf?, failureExtraOf?)` and `debugStateAnswer` takes its extras as `() => DebugExtra`.
- **`IAbapConnection` is `@mcp-abap-adt/interfaces-adt-connection` 5's.** Its `makeAdtRequest(options)` takes no type parameter and answers `Promise<IAdtWireResponse>`, the answer's `data` `unknown`. Every exported signature of the server that names `IAbapConnection` names version 5's; a connection with its own generic `makeAdtRequest` still conforms. The server's own forwarding and recording connections (the batch's phases, the late-bound and envelope-watching connections, the recorder, the runtime feed reader's view) are non-generic, and the three assertions they held are gone. **Migrating:** a caller that passes a type argument (`makeAdtRequest<string>(…)`) drops it and narrows `data` (MIGRATION-24.0, "Embedders: `IAbapConnection` 5").
- **The ADT and connection ranges** (`@mcp-abap-adt/lib`; `server-runtime` the three it declares; `compact-modify` `interfaces-adt`): `@mcp-abap-adt/interfaces-adt-connection` `^5.1.0` (was `^4.2.0`; 5.1 types the optional connection members, next item), `@mcp-abap-adt/interfaces-adt` `^27.4.0`, `@mcp-abap-adt/adt-clients` `^45.5.2`, `@mcp-abap-adt/adt-strategies` `^0.23.1` and `@mcp-abap-adt/connection` `^25.0.0` (was `^23.0.0`). Connection 24 takes the version 5 contract and changes nothing at run time; connection 25 changes what its errors carry (the next section). The server's exported signatures name only connection's `SapConfig`, `SapHttpConfig`, `ILogger` and `CreatedConnection`, unchanged in 24 and 25. interfaces-adt 27.4 and adt-clients 45.5 widen their optional fields to `?: T | undefined` the same way.

### Changed — breaking for an embedder that reads a connection's error: `@mcp-abap-adt/connection` 25

- **`@mcp-abap-adt/connection` `^25.0.0`** (`@mcp-abap-adt/lib`, `server-runtime`): no error the connection hands out, and no line it logs, carries a thrown value's text or a request's config. A security fix: a failed RFC call's error quoted the NW RFC SDK's free text — the gateway's `<host>:<port>`, the time, the kernel's source module — and a tool's answer carried it to the model (measured on the live RFC run of this release). Now a failure is said by its typed facts and fixed words: an RFC call's failure as `RFC call to SADT_REST_RFC_ENDPOINT failed: <codeString>`, with `rfc` (`key`, `group`, `code`, `codeString`).
- **An HTTP failure is no longer the axios error:** an `Error` with SAP's answer as `response` (`status`, `statusText`, `headers`, `data`), `status` and `code`, and no `config`, `request`, `isAxiosError` or `cause`; with no answer, `code` and the words `The request failed: <code>`. **`AuthRefusedError.cause`** is a `WireFailure` copy (`code`, `status`, `rfc`, `response`), not the wire's own error.
- **The server reads such a failure by its facts.** `return_error` and `logErrorSafely` (`@mcp-abap-adt/lib/utils`) took SAP's answer, a refused connection (`ECONNREFUSED`), a timeout and a DNS failure from an `AxiosError` only; they now read an `Error` with a string `code` or a `response` object, axios's or the connection's, so SAP's answer still reaches the tool's answer. **Migrating:** an embedder that read `config`, `request` or `isAxiosError` off a connection's error, or compared `AuthRefusedError.cause` with the original, reads `code`, `status`, `response` and `rfc` instead (MIGRATION-24.0, "Embedders: `@mcp-abap-adt/connection` 25"; connection's own MIGRATION-25.0).

### Changed — breaking for an embedder of the answer helpers and the HTTP interfaces

- **`return_error` (`@mcp-abap-adt/lib/utils`) and `answerFailure` (`@mcp-abap-adt/lib/auth`) answer `FailureAnswer`** (`isError: true`), a subtype of `McpResult`; `FailureAnswer` is a `type` now (was an interface), so it fits the SDK's result with its index signature. `return_error` takes `unknown`. **Migrating:** nothing for a reader of `McpResult`; code that extended the `FailureAnswer` interface intersects the type instead.
- **`return_response(response: ResponseText)`** (`{ readonly data: string }`, exported from `@mcp-abap-adt/lib/utils`) answers `McpResult`; it took an `AxiosResponse`. **Migrating:** an answer whose `data` is not text does not compile — pass the text.
- **`IHttpApplication.use` is two overloads,** `use(handler)` and `use(path, handler)`, as Express states it, so an Express application is an `IHttpApplication` without a cast; `RouteHandler` and `IHttpApplication` are typed by `@types/express` 5, a dependency of `@mcp-abap-adt/lib` and `@mcp-abap-adt/server-runtime` now (it was absent, so their express types read as `any`). **Migrating:** an application whose `use` takes a different signature implements the two forms.
- **The logger adapters take `unknown`** beside the message, as `ILogger` does (they took `any`).

### Changed — for an embedder of `@mcp-abap-adt/lib/config`

- **A copy of `lib` registers its version and a label, not a path.** From 24.0.0 each copy pushes `{ version, label }` (`label` `bundled` inside a Node SEA executable, `dist` otherwise) onto the process-wide registry; `LibInstance` is `LibCopy | EarlierLibCopy`, the second being an earlier copy's `{ file }`, which is kept and counted. The two-copies refusal names each copy by its version and label, and an older copy as `a copy before 24.0.0` — no path. **Migrating:** a reader of `libInstances()` tells the two shapes apart (`'file' in entry`); an older copy's runtime prints `undefined` for a 24.0.0 entry and still refuses to start.
- **`ShutdownProcess` is now `{ on, stdin?, stdout? }`** (`@mcp-abap-adt/lib/state`), and every `processLike` option (`LauncherEdges`, the HTTP and SSE launchers' and `installTransportShutdown`'s) takes it; `processEdges()` hands the process's `on`, `stdin` and `stdout`, not `process` itself. **Migrating:** nothing — an object that is structurally wider, `process` or an `EventEmitter` included, still fits.
- **`parseConfigArg()` without an argument reads the program's arguments** (`process.argv.slice(2)`); it read the whole `process.argv`, so a script path starting with `--conf` was taken for the option. **Migrating:** nothing, unless you relied on that; a call that passes `argv` reads what it is given, as before.

### Removed — breaking for an embedder of `@mcp-abap-adt/lib/utils`

- **`isCloudConnection`** is removed. It read the credential type as the system kind, so it reported an on-premise system with JWT authentication as cloud; nothing is derived from the authorization now. **Migrating:** use the system kind you declared — `--system-type`, `SAP_SYSTEM_TYPE`, or your own configuration (MIGRATION-24.0).
- **`isAlreadyCheckedError` and `safeCheckOperation`** are removed. They read an error's words for "has been checked"; SAP sends those words as a check run's status text, `processed`, a success, and no error carries them, so there was no key to read them by. **Migrating:** read the check run's answer — its status and its messages' types (MIGRATION-24.0).
- **`isAlreadyExistsError` and `parseValidationResponse` judge by T100 key, or by the exception type where SAP gives no key — not by words.** A taken name is SAP's `exc:exception` with `OO 002` (a class validation), `SWB_TOOL 016` (a domain or table validation), `SADT_RESOURCE 001` (creating a class that exists) or `XI 001` (creating a program that exists, `500` `ExceptionResourceCreationFailure`), in any logon language; an `exc:exception` with no key counts by its type, `ExceptionResourceAlreadyExists` (an inference: the answers measured carry a key); the words "already exists" under another key or type no longer count (that type under another key, e.g. `PAK 058` for a held package, does not either), and `isAlreadyExistsError` reads the error's body (`response.data`), not a message string. A refusal SAP sends without a key (the DDL and function group validations' `SEVERITY` `ERROR`) is relayed with `exists` not stated. **Migrating:** pass the error carrying SAP's answer; a refusal without a key is relayed, its text yours to read (MIGRATION-24.0).

### Changed — breaking for a caller of `CreateDomain` and compact `HandlerCreate`

- **`CreateDomain` requires `package_name` in its schema** and describes it ("Package the domain is created in."). It was listed optional, while the handler refused every call without it ("Package name is required") and SAP creates no domain without its package. A call without it is refused by the schema now, naming the argument, and nothing is sent. **Migrating:** nothing for a call that worked; pass `package_name`.
- **Compact `HandlerCreate` `BEHAVIOR_IMPLEMENTATION` takes `behavior_definition`, required** with `class_name` and `package_name`: refused before any request when absent or empty (`behavior_definition is required`). adt-clients' create requires it; the create request on the wire is unchanged. **Migrating:** pass the behavior definition's name (MIGRATION-24.0 has the table).

### Removed — breaking for a caller of `CreateClass`, `CreateProgram` and compact `HandlerCreate`

- **`abstract` (CreateClass) and `program_type` (CreateProgram, HandlerCreate PROGRAM) are removed: SAP ignores both on create** (measured on premise — a class created `abstract="true"` is not abstract, and a module pool, a subroutine pool, `M` and `F` each gave an executable program). **Migrating:** leave them out; make a class abstract in its source, change a program's type after the create (MIGRATION-24.0).

### Changed — breaking for a caller of the create tools: an undeclared argument is refused

- **The create tools refuse an argument their schema does not declare** (the owner): compact `HandlerCreate` and every full `Create*` tool parse with a strict schema, so such an argument — `abstract` and `program_type` among them — is refused before any request: `<argument> is not an argument of <Tool>`. It was dropped without a word. `HandlerCreate` hands a delegated type only the arguments its target declares. Other tools are unchanged. **Migrating:** pass only the arguments the tool lists.

### Removed — breaking for a caller of `UpdateBehaviorDefinition` and `UpdateMetadataExtension`

- **`lock_handle` is removed from `UpdateBehaviorDefinition` and `UpdateMetadataExtension`** (#4): no tool of the full set issues a lock handle, and a handle the instance did not issue is refused, so the argument could only be refused. Both lock, write and unlock themselves, as the other full updates do; a call that still sends `lock_handle` has it dropped by the parse (only the create tools are strict), so the update takes its own lock and the handle is not used. A write under a held lock is compact `HandlerUpdate`'s. Migrating: `docs/MIGRATION-24.0.md`, "Callers of the lock tools".

### Changed — breaking for a caller of `UpdateServiceBinding`: a publication's answer says whether it has completed

- **`UpdateServiceBinding` answers a typed publication result instead of a bare `SUCCESS`.** On premise SAP publishes inside the request: `{ result: 'SUCCESS', completion: 'done', severity, short_text }`. On ABAP Cloud SAP starts the publication or unpublication as a background job and answers once its handler has waited up to 120 s, whatever the job's state (measured: the service answered 95 s and 129 s after that answer): `{ result: 'STARTED', completion: 'background', severity, short_text, note }`, where `note` says the service becomes usable (or stops being usable) once that job ends. `severity` and `short_text` are SAP's `SEVERITY` and `SHORT_TEXT`. The system kind decides, as stated; nothing waits. **Migrating:** read `completion` instead of the word `SUCCESS`; on `background`, read `GetServiceBindingPreviewUrl`'s `live`.

### Added — compact `HandlerSystem`: the system-wide reads in one tool

- **`HandlerSystem`** (the owner, D25, DO21): one compact tool with a required `action`, each action the call of exactly one full tool's entry, so that tool's schema parses its arguments — `search_source` (`SearchSource`), `search_object` (`SearchObject`), `where_used` (`GetWhereUsed`), `package_tree` (`GetPackageTree`), `transports` (`ListTransports`), `atc_findings` (`GetATCFindings`), `atc_results` (`ListATCResults`) and `atc_result` (`GetATCResult`). The action alone picks the tool; nothing is inferred from which arguments a call carries. Each action takes exactly its full tool's arguments, named and typed as there: one flat listed schema (`action` its one required property, the others optional, with no default) and a takes table (`COMPACT_SYSTEM_TAKES`, `@mcp-abap-adt/lib/compact-shared`), each property's words naming the actions that take it. A missing or blank required argument is refused in the target's words by `HandlerSystem`'s listed schema, which checks each action with its target's schema — before dispatch, on every registration path, with `background` true or false and with or without a fresh-connection factory: no session of its own is opened, no run started (`src/__tests__/unit/handlerSystem/argumentsBeforeConnection.test.ts`); a wrong-typed or ill-valued argument, of the action itself or of another action, is refused before dispatch by the listed schema, in `HandlerSystem`'s name; a well-typed argument of another action and an undeclared key are dropped.
- **A long tool** (`LONG_TOOLS`, `tools/long-handlers.json`): `background` defaults to `true`, the read runs on an ABAP session of its own, read with `HandlerBackgroundRunGet` and cancelled with `HandlerBackgroundRunDiscard`; without a background-run strategy it answers in the call and lists no `background`. Read-only: every compact binary serves it, the `-ro` ones included; `HandlerExporter` serves no compact tool and keeps the full tools.
- **Batch mode:** `search_object`, `where_used` of one object without a type filter and not a function module, `atc_findings`, `atc_results` and `atc_result` are recorded (`tools/batch-handlers.json`, by `action`); `search_source`, `package_tree` and `transports` chain their requests and run outside batch mode.
- **Access restrictions narrow it by `action`:** `HandlerSystem.<action>` (`HandlerSystem.where_used`, `HandlerSystem.atc_*`) removes that action from the `action` enum, the description and the argument words, and the arguments only denied actions take from the schema; with every action denied the tool is left out (`src/lib/access/narrowing.ts`, the owner's decision on D25).
- **New exports of `/compact-shared`:** `SYSTEM_ACTIONS`, `SystemAction`, `SYSTEM_ACTION_TOOLS`, `COMPACT_SYSTEM_TAKES`, `compactSystemSchemaFor`, `handlerSystemDefinition`, `handlerSystemDefinitionFor`, `handlerSystemDescription`, `HANDLER_SYSTEM_DESCRIPTION`; `/handlers/read` exports `handleSearchSource`, `handleGetPackageTree`, `handleListTransports`, `handleGetATCFindings`, `handleListATCResults`, `handleGetATCResult` and their definitions in `READ_DEFINITIONS`.

### Removed — breaking for a caller of compact `HandlerSearch` and `HandlerWhereUsed`

- **`HandlerSearch` and `HandlerWhereUsed` are removed** (the owner, D25), with no duplicate beside `HandlerSystem`; a call to either answers as an unknown tool. `HandlerSearch(query, object_type, max_results)` is `HandlerSystem(action: "search_object", object_name: <query>, object_type, maxResults: <max_results>)`, the count's default 100 as before. `HandlerWhereUsed(object_type, object_name, function_group_name, max_results)` is `HandlerSystem(action: "where_used", object_name, object_type)` with `GetWhereUsed`'s arguments: `object_type` a where-used code or a name standing for one (`class`, `TTYP/DA`), not the compact names; a function module as `object_name: "GROUP|MODULE"`; `objects` and the type filters beside them. `where_used` answers every reference: the compact `max_results` cut and `returned_references` are gone. A deny entry `HandlerWhereUsed.<TYPE>` matches nothing and is named in the start line, with no replacement: `where_used` is not narrowed by object type. **Embedders:** `compactSearchSchema`, `compactWhereUsedSchema`, `compactWhereUsedSchemaFor`, `COMPACT_WHERE_USED_TAKES`, `compactWhereUsedDescription`, `COMPACT_WHERE_USED` and `COMPACT_WHERE_USED_ROUTES` are removed from `/compact-shared`. **Migrating:** MIGRATION-24.0, "compact callers: `HandlerSystem` replaces `HandlerSearch` and `HandlerWhereUsed`".

### Added — `GetServiceBindingPreviewUrl` answers the service's live state

- **For a published binding, `GetServiceBindingPreviewUrl` reads the service's `$metadata` once** and answers `live: true` when it answers `200`, else `live: false` with SAP's `live_status` and `live_text` — on ABAP Cloud the gateway answers `403` "The request has been blocked by UCON." until SAP's publication job ends; on premise an unpublished service answers `404`. One request, no retry; a credential refusal ends the call, and a failure with no answer from SAP is `live_failure`, without failing the read. An unpublished binding answers `live: false` with no request.

### Removed — breaking for a caller of `GetEnhancementImpl` on a cloud system

- **`GetEnhancementImpl` is no longer offered on cloud systems** (the owner): it reads a source code plugin (`ENHO/XHH`), and source code plugins are not supported in ABAP Cloud. The cloud binaries no longer list it; on premise it is unchanged. **Migrating:** on a cloud system, read BAdI implementations and enhancement spots with `GetEnhancementSpot` and `GetEnhancements`.

### Removed — breaking for a caller of `GetAbapAST`, `GetAbapSemanticAnalysis` and `GetAbapSystemSymbols`

- **`GetAbapAST`, `GetAbapSemanticAnalysis` and `GetAbapSystemSymbols` are removed** (the owner): they parsed ABAP in this process with regular expressions, and SAP states an object's structure itself. The handlers (`handleGetAbapAST`, `handleGetAbapSemanticAnalysis`, `handleGetAbapSystemSymbols`) go with them. **Migrating:** for an object's structure, `GetObjectOutline` (Added) with the source reads, which take a line range now; for what an object defines and uses, `GetObjectOutline` and `GetWhereUsed` (MIGRATION-24.0).

### Changed — breaking for a caller of `SearchSource`: every source, hits only, complete masks, one run

- **`SearchSource` scans every source-bearing object a package lists.** `object_types` takes `PROG`, `FUGR`, `CLAS`, `INTF`, `DDLS`, `BDEF`, `DDLX` and `SRVD`, all of them by default (it took `PROG`, `FUGR` and `CLAS`): program includes (`PROG/I`, main type `PROG`), a class's four local includes (`definitions`, `implementations`, `macros`, `testclasses` — the hit's `include`), interfaces, CDS data definitions, behavior definitions, metadata extensions and service definitions are read, each through its adt-clients reader. A function group's include SAP addresses under the group (`objecturi` `…/functions/groups/<g>/includes/<i>`), or lists as `FUGR/I` without an address, is read through the function include reader; one addressed under `/programs/includes/` through the include reader. **Migrating:** pass `object_types: ['PROG', 'FUGR', 'CLAS']` for the old scan (MIGRATION-24.0).
- **Only hits are answered; what cannot be read is skipped** (the owner, DO15, DO17). The answer is `results` (each hit: `devclass`, `object_type`, `object_name`, `include`, `line`, `snippet` up to 255 characters), `scanned` and `truncated.by_object_cap`. `scanned` counts only what was done: `objects` the objects read (at least one source), `sources` the sources read (each once, however many objects name it), and `objects_with_hits`. A source or object that cannot be read, a mask search SAP refuses and a package whose root is refused (`404` included) are skipped with no entry and not counted; a named package that does not exist yields no hit — SAP answers it as an empty package, and no package is counted (`scanned.packages` is removed; DO26); a readable source of an object is still searched when another failed; a credential failure still ends the call. `emit_no_hits`, its `no_hits` answer and the `failures` list are removed — a call that still sends `emit_no_hits` has it dropped (`SearchSource` is not a strict tool). **Migrating:** read the objects with hits from `results`; an object without a hit is no longer listed (MIGRATION-24.0).
- **A package mask is `*` / `?`** (the owner, DO12): `*` zero or more characters, `?` one; `+`, `_`, `%` and `#` are characters of the name, so an entry with `+` and neither `*` nor `?` is an exact package name (`+` was a wildcard, `?` was not). **Migrating:** write `*` where `+` was meant as a wildcard (MIGRATION-24.0).
- **One run reads every target** (the owner, DO20): `max_objects`, `start_at`, `next_start_at`, `total_targets` and `truncated.by_max_objects` are removed — a call that still sends `max_objects` or `start_at` has them dropped. `max_hits_per_object` has no default (it was 100): absent, an object's hits are not limited; given, each object is limited to it and `truncated.by_object_cap` is set when one was cut. **Migrating:** run a large scan in the background (the default) and read its `run_handle` with `GetBackgroundRun`; pass `max_hits_per_object` for the old cap (MIGRATION-24.0).
- **A read that fails before SAP answers ends `SearchSource` as an error** (the owner, DO22): what is skipped is SAP's answer — a failure carrying a response with an HTTP status, whatever its `origin`, or an ADT refusal; a failure with no answer (an unreachable host, a network failure), a defect, and a failed batch envelope (other than the outer `404`, which falls back to single requests) end the call with the failure, as a credential refusal does. **Migrating:** nothing to do for SAP's refusals; an error that a 24.0.0 development build skipped is now the call's answer (MIGRATION-24.0).
- **A hit in a function module names the module** (the owner, DO18): `object_type` `FUGR/FF` (the ADT code SAP answers for a module, measured on premise), `object_name` the module, `function_group_name` its group and no `include` — what `GetFunctionModule` takes; it was the group's hit with the module in `include`. Each module is a separate object: counted apart from its group in `scanned.objects` and `scanned.objects_with_hits`, with its own `max_hits_per_object`. **Migrating:** read a module's hit with `GetFunctionModule` (`function_module_name` = `object_name`, `function_group_name`) (MIGRATION-24.0).
- **A hit's type is its ADT code where the main type was ambiguous** (the owner, DO27): a program include's hit is `object_type` `PROG/I` (read with `GetInclude`, `include_name` = `object_name`), a program's stays `PROG` (`GetProgram`); a hit in an include a function group addresses under itself (or lists as `FUGR/I` without an address) is `FUGR/I`, `object_name` the include, `function_group_name` its group and no `include` — what `GetFunctionInclude` takes —, and one in an include the group lists under `/programs/includes/` is `PROG/I`. A group include is its own object, like a module: counted apart from its group in `scanned.objects` and `scanned.objects_with_hits`, with its own `max_hits_per_object` allowance and capped flag (it was the group's hit, `FUGR` with `include`, sharing the group's). `object_types` keeps its family values: `PROG` and `FUGR` select as before. **Migrating:** read a hit by its `object_type` alone — `PROG/I` with `GetInclude`, `FUGR/I` with `GetFunctionInclude` (`function_group_name`, `include_name` = `object_name`) (MIGRATION-24.0).
- **A program include listed by several function groups is one object** (the owner, DO28): an include two groups list under `/programs/includes/`, or that a group lists and its package holds as its own `PROG/I`, is answered and counted once — its hits once, once in `scanned.objects` and `scanned.objects_with_hits`, one `max_hits_per_object` allowance and capped flag, from the first listing in the scan order (its `devclass` that listing's); a later listing adds nothing and takes no room of `max_hits`. 23.x answered it under each group that listed it, as that group's hit (MIGRATION-24.0).
- **The line match is a strategy** (the owner, DO14). `runSearchSource` takes it in `OrchestratorDeps.lineMatch` (`LineMatchStrategy`: a source's lines and the scan input in, its hits and `capped` out), and `runSearchSourceWithContext` in its third argument (`{ lineMatch, sapAnswers }`, beside the SAP-answer strategy, `OrchestratorDeps.sapAnswers`), with no default inside the orchestrator; the shipped `substringLineMatch` keeps the match as it was, `skipSapAnswers` skips every SAP answer. **Migrating:** an embedder of the orchestrator passes `{ lineMatch: substringLineMatch, sapAnswers: skipSapAnswers }` (MIGRATION-24.0).
- **The description says what the tool does, its arguments and its answer;** the advice lines (one call per destination at a time, combining terms, concrete package names) are gone.

### Removed — breaking for a caller of `SearchSource`: `time_budget_ms` and `timeout`

- **`SearchSource` takes neither `time_budget_ms` nor `timeout`** (the owner, DO11): no deadline of the server's ends a scan; the call ends on its result, and `truncated.by_timeout` is gone. It runs as every long tool runs (below). **Migrating:** run a large scan in the background (the default) and read its `run_handle` with `GetBackgroundRun`; end a running scan with `DiscardBackgroundRun` (MIGRATION-24.0).

### Changed — breaking for a caller of the long tools: background by default, no `timeout`

- **A long tool answers a `run_handle` by default** (the owner, D24). Every listed long tool (`GetWhereUsed`, `SearchObject`, `SearchSource`, `GetPackageContents`, `GetPackageTree`, `GetObjectsList`, `GetStructuresList`, `GetIncludesList`, `RuntimeListFeeds`, `ListTransports`, `GetSqlQuery`, `GetTableContents`, `GetObjectInfo`, `DescribeByList`, `GetATCFindings`, `ListATCResults`, `GetATCResult`, `RuntimeGetProfilerTraceData`, `RuntimeAnalyzeProfilerTrace`; compact `HandlerSystem`, `HandlerDumpList`, `HandlerGetData`, `HandlerProfileView`, `HandlerGet`) runs on an ABAP session of its own and takes `background`, default `true`: a call without it answers at once with a `run_handle`, and the result is read with `GetBackgroundRun` (compact `HandlerBackgroundRunGet`); `background: false` answers the result in the call, on a session of its own, as 23.x answered it. Every binary serves the background-run tools, the `-ro` ones included (`GetBackgroundRun`, `ListBackgroundRuns`, `DiscardBackgroundRun`; compact `HandlerBackgroundRunGet`, `HandlerBackgroundRunList`, `HandlerBackgroundRunDiscard`): a long tool only reads, so a `-ro` binary's runs are reads alone (the owner, D24). A server without a background-run strategy, or one serving no tool that reads the runs (an embedder without `backgroundRuns`, `HandlerExporter`, a group registered on its own `McpServer`), lists a long tool without `background` and answers it in the call. A server instance given a strategy serves the background-run tools beside any long tool its registry carries — the full ones beside a full long tool, compact's beside a compact one, whatever the exposition or registry (the owner, D24); without a strategy no background-run tool is listed, also where the registry carries them (before: listed, answering `background_runs_unavailable`), and a plain registration lists none. In batch mode a long read is recorded; `background: true` there is refused `batch_no_background` (was `batch_no_timeout`). `HandlerGet`'s run-reading parts (`UNIT_TEST` / `CDS_UNIT_TEST`, `activation_status`, `activation_results`) are read in the call on the instance's connection; a `background` on them is refused before anything is sent. **Migrating:** pass `background: false` for the result in the call, or read the `run_handle` with `GetBackgroundRun` (MIGRATION-24.0).
- **`DiscardBackgroundRun` cancels a running read** (and compact `HandlerBackgroundRunDiscard`): the caller's run is checked first (an unknown handle and someone else's answer alike, "not available", nothing sent), the read's own session is logged off, SAP ends the read, and the run reads `cancelled` (answer `{ run_handle, state: 'cancelled' }`). A finished run's answer is removed, as before; a running code run (`RuntimeRunClass`, `RuntimeRunProgram`, `HandlerProfileRun`) is refused, as before. The cancel is final: a late answer or the read's rejection after it changes nothing, and the store's `finish` is called once per run.
- **A read run is answered once.** `GetBackgroundRun` (compact `HandlerBackgroundRunGet`) answering a finished or cancelled read removes it, so the 16-per-caller limit does not fill up. Once Get answers a finished or cancelled read, that read is gone: a Get response lost on the way cannot be recovered, `ListBackgroundRuns` no longer shows it, and the read must be started again. A code run's answer is kept until `DiscardBackgroundRun`, as before.
- **`SearchSource` is a long tool again:** it runs on an ABAP session of its own, in the background by default, and leaves the instance's main flow free while it scans.

### Removed — breaking for a caller of the long tools: `timeout`

- **`timeout` is removed from every long tool** (the owner, D24): no deadline of the server's ends a read; a read ends when SAP answers, or when `DiscardBackgroundRun` cancels it. The timed-out answer (`timed_out`) is gone. **Migrating:** drop `timeout`; to end a running read, call `DiscardBackgroundRun` with its `run_handle` (MIGRATION-24.0).

### Changed — breaking for an embedder's background-run strategy (`IBackgroundRuns`)

- **`BackgroundRunAnswer` gains `cancelled?: true`,** and `BackgroundRunListing['state']` / `BackgroundRunRecord['state']` gain `'cancelled'` (`BackgroundRunState`, exported from `@mcp-abap-adt/lib/embeddable`). The library hands a cancelled read's answer to `finish` with `cancelled: true`; a strategy keeps it as any answer and answers `state: 'cancelled'` for it (`@mcp-abap-adt/background-runs-memory` does). No method is added. The library calls `discard` right after `get` answered a read run's finished or cancelled answer. The running runs' controls are held by a `BackgroundRunOwner` (exported from `@mcp-abap-adt/lib/embeddable`): an instance creates its own unless its host hands it one (`backgroundRunOwner`); the HTTP and SSE servers hand every instance theirs. `StartBackgroundRunOptions` takes `kind` (`'code' | 'read'`) and `register` (the instance's control of a running run); `runLongCall` takes no `timeoutSeconds`. **Migrating:** answer `'cancelled'` for a kept answer with `cancelled: true` (MIGRATION-24.0).
- **`LONG_TOOL_ADVICE` has new words; `TIMEOUT_FIELD`, `timeoutField`, `TIMEOUT_DESCRIPTION`, `timedOutAnswer`, `timedOutWords`, `TimedOutAnswer`, `readTimeout`, `withoutTimeout`, `TIMEOUT_INVALID_WORDS`, `TIMEOUT_NOT_FOR_RUN_WORDS`, `MAX_TIMEOUT_SECONDS` and `BATCH_NO_TIMEOUT_WORDS` are removed;** `LONG_BACKGROUND_FIELD`, `COMPACT_LONG_BACKGROUND_FIELD`, `BACKGROUND_NOT_FOR_RUN_WORDS` and `BATCH_NO_BACKGROUND_WORDS` are added.

### Changed — breaking for a caller of the activation tools: an activation SAP did not carry out is an error ([#351](https://github.com/fr0ster/mcp-abap-adt/issues/351))

- **An activation answered with the objects still inactive is an error, naming them in `still_inactive`.** With `preauditRequested=true` SAP_BASIS 751 answers `POST /sap/bc/adt/activation` with `ioc:inactiveObjects` and activates nothing (measured); S/4HANA 2025 answers a checklist saying no activation ran, with no message, both when there was nothing to activate and when objects stayed inactive (measured). adt-clients 45 reads the inactive list once after such a checklist, and adt-strategies 0.22's `analyseActivation` judges both answers. Every tool that activates — the `Activate*` tools, `ActivateObjects`, `ActivateObjectLow`, compact `HandlerActivate`, and every create or update with an activate step — answers `isError` with `still_inactive: [{ name, type, uri, parent_uri? }]`, the objects SAP lists; a silent checklist whose objects the inactive list no longer names stays a success with `nothing_to_activate: true`. The success answer's `activation_not_stated` (with its `objects`) is gone: such an answer is that error now. **Migrating:** read `isError` and `still_inactive`; send the objects again with `preaudit: false` (MIGRATION-24.0).
- **`ActivateObjects` and `ActivateObjectLow` send `preaudit` on both paths.** One object of a type with a family (the codes the description lists) was activated with `preauditRequested=true` whatever `preaudit` said; it is sent as given now, default `true`, as on the group path.
- **A group activation takes the endpoint the system offers.** `ActivateObjects` and `ActivateObjectLow` with more than one object, or one of a type with no family, read the system's discovery (`GET /sap/bc/adt/discovery`) first: where it offers the activation runs, the run as before (start, status, results); where it does not (SAP_BASIS 751 with a partial discovery, 7.40), one `POST /sap/bc/adt/activation` for every object, answered and judged as a single-object activation. A discovery that cannot be read is an error at step `discovery`, and nothing is activated. `CreateFunctionGroupUnitTest` and `UpdateFunctionGroupUnitTest` activate the test include, the group and its main program the same way. Compact `HandlerActivate` is unchanged: one request, the run started.
- **A run whose results say no activation ran and give no message is checked against the inactive list.** After such results, `ActivateObjects` and `ActivateObjectLow` read `GET /sap/bc/adt/activation/inactiveobjects` once: the run's objects still listed are an error with `still_inactive`; none listed is `nothing_to_activate: true`; a read that fails, or answers no list, is an error at step `inactiveObjects` ("the activation's outcome could not be decided"). Other results are read as before.
- **A run whose results carry an error-severity message is an error.** `ActivateObjects` and `ActivateObjectLow` on the activation runs answered such a run `isError: false` with `activated: false` and the refusal in `message`; they answer it `isError: true`, `origin: "refusal"`, the `message` naming each refused object and SAP's words, and `messages` holding every message of the results (`type`, `text`, `objectName`), as a single object's refusal and the synchronous group activation already answered. A run SAP cancelled with no error-severity message, and nothing to activate, are answered as before. **What you do:** read `isError`; the refused objects are in `message` and `messages`.

### Changed — the ADT dependencies: adt-clients 45, adt-strategies 0.22, interfaces-adt 27

- **A create states its language once (#348).** Given `master_language`, or else a session language (`SAP_LANGUAGE`, `x-sap-language`), a create writes it as the body's language attributes and sends it as `sap-language`; given neither, it writes no language and sends no header, and SAP takes its logon language. 23.x wrote `EN` when nothing was given. **Migrating:** pass `master_language: 'EN'` where `EN` was counted on (MIGRATION-24.0).
- **`HandlerValidate` `FUNCTION_MODULE` requires `description`**, refused before anything is sent when absent: SAP answers `400` without one (measured), and adt-clients 43 types the validation so. **Migrating:** pass the module's description.
- **`CreateTransport` `transport_type: 'customizing'` creates a Customizing Request (`W`)**, where it sent a Transport of Copies (`T`) that SAP refused without a real target; `workbench` stays `K`.
- **One `@mcp-abap-adt/interfaces-adt`, 27.** `@mcp-abap-adt/adt-clients` `^45.3.0` and `@mcp-abap-adt/adt-strategies` `^0.22.2` depend on `interfaces-adt` `^27.2.0`, as the server does (`@mcp-abap-adt/server-runtime` and `@mcp-abap-adt/compact-modify` too), so an install has one copy of the contract types.
- **RFC on `@mcp-abap-adt/connection` 22 and `@mcp-abap-adt/sap-rfc-lite` 0.4** (`@mcp-abap-adt/lib` and `server-runtime`: connection `^22.0.0`, `interfaces-adt-connection` `^4.1.0`; `lib`: the optional sap-rfc-lite `^0.4.0`, the one connection 22 loads, so the tree holds one copy). Over RFC an error that ends the stateful conversation ends the connection's session: nothing reopens it on its own (sap-rfc-lite 0.3.x opened a new ABAP session without a word), the request fails `ADT_SESSION_REPLACED` and the connection is spent; a failure names the RFC SDK's error by fields, which adt-clients 45.3 carries on the verdict as `getError().rfc` (`interfaces-adt` 27.2). A request carries its passport as the RFC call's passport, no longer as a header field. An embedder holding a connection: connection's MIGRATION-22.0.
- **One `fast-xml-parser`, 5.12** (`@mcp-abap-adt/lib`: `^5.12.0`, from `^5.11.2`): the tree holds one copy, the one adt-clients 45.3 and adt-strategies 0.22.2 take, and 5.11.2's low advisory (GHSA-474x-hrwr-fgx4, quadratic CPU scanning an unterminated stop-node tag) is gone from `npm audit`.
- **A metadata document is patched by adt-clients** (`@mcp-abap-adt/adt-clients` 45.2.0, `patch<Type>Document`): the domain, data element, table type, function group, package and message class writes — `CreateDomain`, `UpdateDomain`, `UpdateDomainLow`, `CreateDataElement`, `UpdateDataElement`, `UpdateDataElementLow`, `CreateTableType`, `UpdateTableType`, `UpdateFunctionGroup`, `UpdatePackage`, `UpdatePackageLow`, `UpdateMessageClass` and the compact routes to them — read the document, have the library write the fields given (each found by its path from the root, the description on the root and added when absent; every other byte as SAP stored it) and write it back. The server's own patchers are gone (`src/lib/strategies/xmlPatch.ts` and the five `*Patch.ts`); the values stay the server's: the create defaults, upper-casing, a data element's `type_name` fallback and label lengths. **The description is passed as given**, no longer cut at 60 characters (40 for a function group): SAP's answer to a longer one reaches the model as it is — `400` `SWB_TOOL/018` for a domain, data element, table type or package, `400` `FUNC_ADT/103` for a function group, nothing stored; a message class stores the first 60 (measured on premise and on ABAP cloud). **A read that cannot be patched is the step's failure:** an empty or not well-formed read (ADT's `200` with no body for an object not ready yet), another type's document, or a field with no place in the document is answered `isError` with `step: "patch"`, `code: "DOCUMENT_NOT_PATCHED"` and words naming the field; nothing is written, and a lock taken is released. `UpdateDomainLow` and `UpdateDataElementLow` read a length or a count from `properties` as a number or its digits, a flag as a boolean or `true` / `false` (anything else is left out, as a value of no known kind was), and `UpdateDataElementLow` refuses a `type_kind` other than the five SAP knows before anything is sent. **Migrating:** keep a description within SAP's limit, or read SAP's refusal (MIGRATION-24.0).
- **A logon asks for its CSRF token once** (`@mcp-abap-adt/connection` 21): one request per endpoint, no retry and no delay, so a logon against a closed port fails at once with its own error, where it made four requests about a second apart. The fallback to `/sap/bc/adt/discovery` after a `404` or `501` is still asked once, and the named resends (a pooled socket that ended before any answer byte; one resend after a refusal over the CSRF token; one more attempt after the credential's renewal) are unchanged. Nothing in the server named the removed names (`CSRF_CONFIG.RETRY_COUNT` / `RETRY_DELAY`, the establish context's `retries`, `retryDelayMs`, `isFatal`).

### Changed — compact routes parse with their target's schema

- **Each compact read and part route is the target tool's entry:** `HandlerGet` (the source and metadata reads of every type, the `urls`, `contents` and `main_programs` parts, the address parts, the unit-test results), `HandlerSystem` (each action) and `HandlerGetData` call their target's `call`, so the arguments are parsed with the target's own schema before its handler runs. An argument the target requires and the compact tool does not (an object's name, `run_id`) is refused in the target schema's words, naming the target and the argument, before any request; 23.x ran the target's handler and refused in its own words. A target's schema defaults now reach its handler: the same values the handlers applied when absent, except `HandlerGet` part `virtual_folders`'s `with_versions` and `ignore_short_descriptions`, which adt-clients now sends as `false` where it sent none (`GetVirtualFolders`' schema defaults). `GetObjectStructure` is called with its own arguments (`objecttype`, `objectname`).
- **A listed long tool refuses its arguments by its listed schema, before dispatch** (the owner, 2026-11-17: the schema is the one check of a call): `GetWhereUsed`, `GetPackageContents`, `GetPackageTree`, `GetObjectsList`, `GetStructuresList`, `GetIncludesList`, `GetObjectInfo`, `RuntimeListFeeds`, `SearchObject`, `GetSqlQuery`, `GetTableContents`, `DescribeByList`, `GetATCFindings`, `ListATCResults`, `GetATCResult`, `RuntimeGetProfilerTraceData`, `RuntimeAnalyzeProfilerTrace`, and compact `HandlerGet`, `HandlerGetData`, `HandlerSystem`, `HandlerDumpList`, `HandlerProfileView` checked a required name, "exactly one of" two forms, a type of the variant's list, a page size or a dumps filter in their handlers — after the long read had opened its own session (`background: false`) or started a run that answered a `run_handle` (`background: true`); without a fresh-connection factory they answered `fresh_connection_unavailable`, and `HandlerExporter`'s entries asked the resolver first (measured on the stand-in). Each rule is its schema's now (`requiredText`, an object-level rule; a type list on each variant's schema), in the words the handler answered, a blank value refused as a missing one; `HandlerSystem`'s schema checks each action with its target's schema and `HandlerGet`'s each member and part with its route's target's (the reads it routes to — `GetClass`, `GetProgram`, … — hold their required names too), each refusal naming the target. The SDK refuses before dispatch on a server and a plain registration; `HandlerExporter` checks the schema of the kind it states before any scope, resolver or access check; the deny list's narrowed schemas keep the rules. `DescribeByList`'s `objects[].name` is listed required. A refused call answers the SDK's validation error (`MCP error -32602`) where the handler answered its words (`src/__tests__/unit/longTools/argumentsBeforeConnection.test.ts`, `src/__tests__/unit/handlerSystem/argumentsBeforeConnection.test.ts`). **Embedders:** `defineTool` takes two arguments again; `requiredText`, `nonBlankText`, `stated`, `withInCallSchema`, `onEveryVariant`, `schemaOn` and `argumentsRefusalOf(definition, args, variant)` are exported from `@mcp-abap-adt/lib/handlers`; `HandlerEntry` carries no `refusesArguments`. **Migrating:** MIGRATION-24.0, "compact callers: refusals in the target tool's words".
- **A tool stated per variant is read on the variant of the call, and refused `system_type_required` without one, before anything is taken:** the schema of no variant (its type lists unread) was what an entry's call, a compact tool's target and `HandlerSystem`'s own fallback reread — the fallback defaulted to the on-premise lists, so on cloud `HandlerSystem` `search_object` `object_type: "SIA1"`, a name of the cloud table alone, was refused after its listing took it; and with no kind stated or recorded, `GetObjectInfo`, `GetObjectsList`, `GetWhereUsed`, `GetIncludesList`, `SearchObject`, `HandlerGet` and `HandlerSystem` opened their long read's own connection before `system_type_required` (measured on the stand-in). Every reread is the variant's own schema (`defineTool`'s call on its connection's kind, the server before the call takes a connection, a plain registration before its handler, `HandlerExporter` before any scope), a value of one table is taken on its variant and refused on the other, and no kind is `system_type_required` before any connection, fresh session or run (`src/__tests__/unit/longTools/variantRules.test.ts`). An entry called directly answers the variant schema's words (`Invalid option: expected one of …`) where `RunATC` and `HandlerActivate` answered their handler's for a value the listing already refused. **Migrating:** state the kind (MIGRATION-24.0, "compact callers: refusals in the target tool's words").
- **One kind per server** (the owner, 2026-11-17): a server's system kind is fixed once, at construction — its `systemType`, else `SAP_SYSTEM_TYPE` as it is then (an embedder's fallback; `StreamableHttpServer` and `SseServer` fix theirs and hand it to every pooled instance) — and is the one kind its listing, its argument checks and its dispatch use; nothing re-reads it per call from the connection or the environment, and the listing never changes after construction. Construction stays infallible: with no kind, every call that takes a connection answers `system_type_required` before anything is taken (an embedder's own `StreamableHttpServer` read `SAP_SYSTEM_TYPE` at each call before). A connection whose recorded kind (the factory's record) or declared kind (`declareSystemKind`) is another is refused `system_type_conflict` before any connection use, flow or run, on the server path too — before, a server stating `onprem` ran on a connection the factory built for cloud, and a connection declared cloud after an `SAP_SYSTEM_TYPE=onprem` start was read on cloud against an onprem listing. A plain registration and `HandlerExporter` keep their one rule: the kind they state; stating none, a tool stated per variant is refused `system_type_required`, and a tool listed alike on every variant runs on the connection's recorded or declared kind, which a statement of none no longer erases; a connection recorded or declared for another kind than the stated one is refused `system_type_conflict` (`src/__tests__/unit/checkedKind.test.ts`: the listed, checked and dispatched kinds equal for every combination of stated, environment, recorded and declared kinds, every disagreement refused; `src/__tests__/unit/longTools/oneKind.test.ts`). The kind is checked at the points every connection passes before it is used (`admitOnKind`, `src/lib/connectionFactory.ts`, which also gives a connection with no kind of its own the kind in force, so its dispatch never falls back to `SAP_SYSTEM_TYPE` — before, an undeclared injected connection's registry callback dispatched on the environment's kind; `src/__tests__/unit/longTools/admittedKind.test.ts`; a stdio start's `bornAtStart` checks it too): the server's `getConnection` — every call, a registry's own callback and the debugger's sends on the main connection alike; before, a registry's callback took a connection of another kind and its system lookup ran — and `openFreshConnection` — the long reads', background runs', the debugger's and `force_new_connection`'s own connections; before, a host's `freshConnection` that returned a connection built for another kind was connected and used. A plain registration's calls run on the kind it was listed for: a provided context of another kind is refused `system_type_conflict` (before, its kind replaced the listed one). `src/__tests__/unit/sources/connectionAcquisition.test.ts` pins every path that hands a connection to work, so a new one fails until reviewed; `src/__tests__/unit/longTools/kindAtEveryConnection.test.ts`. **Migrating:** state `systemType`, or set `SAP_SYSTEM_TYPE` before constructing the server; inject a connection of the server's kind (MIGRATION-24.0, "Starts: nothing stated is ignored").
- **The compact writes are typed and delegate through the target's entry.** `HandlerCreate`, `HandlerUpdate` and `HandlerDelete` parse their arguments with the compact schema they serve, and a delegated create or update is parsed with the target's schema: a create delegated to `Create<Type>` (`PACKAGE`, `TRANSPORT`, `TABLE`, `DDL`, `CLASS`, `PROGRAM`, `INCLUDE`, `INTERFACE`, `FUNCTION_MODULE`) without a field the target requires, or with a value outside a list it declares (`package_type` among them), and an update delegated to `Update<Type>Low` without the name it requires, are refused in that schema's words, naming the target, before any request. Called through the route maps directly (not over MCP, where the tool's schema parsed them first), a key the compact schema does not declare is dropped, and a listed value outside its list or an absent `lock_handle` is refused in the schema's words.

### Changed — the gate

- **`noImplicitAny` is on** in every `tsconfig` (`strict` governs); Biome is pinned to `2.5.15`, with `noExplicitAny`, `noImplicitAnyLet` and `nursery/noUnsafeTypeAssertion` as errors over every package's `src` and `scripts`; `lint:check`, `lint` and the build's check cover the same directories.
- **A source scan** (`src/__tests__/unit/sources/staticTypes.test.ts`) reads the syntax tree of every production source and refuses every type assertion but `as const` (in JavaScript a JSDoc `@type` assertion too), every `any` (JSDoc's `*` and `?` too), every non-null or definite-assignment `!`, and the `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` and `biome-ignore` comments; a fixture proves each refusal. It reads every git-tracked production source of every package (`src`, `scripts`, `tools`, `bin`; `.ts`, `.mts`, `.cts`, `.js`, `.mjs`, `.cjs`) and has no allow-list: the three assertions `IAbapConnection.makeAdtRequest<T>` forced went with `@mcp-abap-adt/interfaces-adt-connection` 5.
- **`exactOptionalPropertyTypes` is on** in every `tsconfig`: the build and `test:check` refuse an `undefined` passed to a `?: T`.
- **The type gate: `any` is an error, written `unknown` a warning** (`src/__tests__/unit/sources/unknownSweep.test.ts`, `helpers/unknownSweep.ts`), over every production project (every package's `src` and the root's `scripts`), each program accepted by the compiler first: a configuration that does not parse, or a diagnostic before emit (a sibling's `dist` not built, an import unresolved), fails it, naming the project. The keyword `any` written, and every expression the checker types `any` (`JSON.parse`'s answer, an element of `Array.isArray`'s `any[]`, `Reflect.get`'s, a third party's declaration), is an error unless it is inside a listed boundary (`PARSE_SITES`, `THROWN_READERS`, `SINK_SITES`, `SINK_CONTRACTS`) or handed on whole into a slot declared `unknown` or `any`; returned into `Promise<unknown>` or handed to a type parameter it is laundered, and an error. Every `unknown` is reported where it enters, and fails nothing: the keyword written, a call's or a `new`'s answer or a member read whose declaration brings it, a callback's parameter its contract types, a catch binding — each with its origin (`OURS` at its own line; `EXTERNAL` as a package's `name@version` and member; `LANGUAGE`; `UNRESOLVED`, never dropped) and the list that covers it, or none; a site a third party's contract forces (`FORCED_BY_CONTRACT`: `ILogger`'s meta, `IAbapRequestOptions.params`, `IAdtWireResponse.data`, `JSON.stringify`'s replacer value) names that member. `npm run sweep:unknown` prints the report origin first, with counts covered and not; CI writes it to the job's summary. No analysis of who brought a value in: the gate replaces the provenance audit of the earlier steps, and a caught value is inspected only in a reader of thrown values (`thrownAs`, `asError`, `messageOf`). Typed on the way: an answer serializer's payload (`json<P>`) and a tool result's content (`ToolContentItem.json` an `AnswerValue`, `.text` a string), the debugger sessions' origin (`HandlerContext` by default), a header-wrapped member's answer (an `IAdtResponse`, its failure an `IAdtError`), an `ETag` list's and a lock handle list's first entry, and the type-level `unknown` of the ADT contracts' conditional types. Typed by it, beyond the list that follows: a value an answer, a request or the transport types `unknown` (`data`, `params`, `request`) is told apart once (`wireValueOf`) and read by its kind, an answer's body as text through `bodyTextOf`, read once; a debugger stop's settled rejection is read by a reader of thrown values; a zod shape is read for its keys; the SDK hands a registered tool its arguments as `ToolArgs`; a node structure answer is our `NodeLevel` (`NodeAnswer`), and the walk's branches for the library's own node reading and the raw wire, unreachable and reading `objectType` where the library writes `type`, are gone; a metadata read answers its document (`AdtReading<string>` or the document); `GetPackageTree` reads its metadata and its node structures each by its own answer; the debugger's answer readers take a document or nothing; `GetEnhancements`, `GetIncludesList` and `GetStructuresList` read their documents as the shipped readings answer them; a started unit test run answers its id; `withLock`'s release answer is a type parameter; `makeAdtRequest` (`/utils`) takes no `data` or `params`; the result-set table and the search filter readers are checked against the readings they hold; a request's `params` are read as a parse (`paramAction`). Typed by the same audit's earlier steps: `BatchAnswers`' ask (`AnswersAsk`: `number?: number`, `numbers?: readonly number[]`), the list answers of `GetEnhancements` and `GetWhereUsed`, a handler group's tool search `_meta` (`SearchMeta`), `failedPayloadOf` (an `McpResult`), the `systeminformation` response (the connection's `IAdtWireResponse`), `parseLoginTimeout` and `--shutdown-timeout`'s reader (the configured value `Parameter.parse` hands them), and `HeaderInvocation`, which no longer carries the call's answer as `unknown` (`redo(headers)` makes the call again; the call reads its own answer). **Migrating:** MIGRATION-24.0, "Embedders: what the every-node sweep typed".
- **No connection member is detected at run time** (`@mcp-abap-adt/interfaces-adt-connection` 5.1): `disconnect`, `flushGoodbye`, `isConnected`, `beginCriticalSection` / `endCriticalSection`, `getSessionType` / `getSessionMode`, `sessionCookies` and `getConfig` are optional members of `IAbapConnection`, called with `?.`; `capability.ts` (`hasMethod`) is gone. The late-bound and envelope-watching batch connections forward each session member to the same-named member of the connection under them and have it only while that connection does, since the contract types its answer a session: a member the connection lacks (or, late-bound, no connection) is absent instead of a method answering `undefined`. The envelope watch over a batch's late-bound target follows every `point()` and `seal()` of it (`LateBoundConnection.onPoint`), so the session members answer as the connection the target points at when they are called, as before. What `getSessionType?.()` and `getSessionMode?.()` answer, and which member of the connection each calls, is unchanged.
- **The test infrastructure holds no `any`** (every `helpers` and `testers` directory of a `__tests__` tree): Biome's `noExplicitAny` and `noImplicitAnyLet` are errors there, and the source scan refuses `any` in it. The live tests' config is parsed once through a zod schema (`src/__tests__/integration/helpers/testConfigSchema.ts`): a value of the wrong type for a key the harness reads is refused at load, naming the file and the path. **Migrating** (a contributor): fix a value the load refuses; a live test reads its case's params through a schema of what it reads (MIGRATION-24.0, "Contributors: the test config is parsed, the testers take typed parameters"). The gates are described in `docs/development/CODE_GATES.md`.
- **Removed debug branches:** `canRefreshToken` and `__debugId` in `src/lib/utils.ts`.
- **No regular expression in production code.** A scan (`src/__tests__/unit/sources/noRegexOverInput.test.ts`) reads the syntax tree of every production source of every package — `src`, `scripts`, `tools` and each package's sources, `.ts`, `.js`, `.mjs` and `.cjs` — and refuses a regular-expression literal, any reference to `RegExp` (by name or string key) and a `match` / `matchAll` / `search` call on a receiver the type checker reads as a string (or untyped), or given a string, and such a method taken off a string uncalled (`call`, `bind`, `String.prototype`, destructuring); there is no allowlist, and a fixture proves each refusal. Names, URIs, timestamps, paths, tool output and the source lines the server still scans are read with plain string code (`src/lib/plainText.ts`), the portable build bundles without an esbuild plugin (`node-gyp-build` aliased to the embedded-addon loader, the version modules written into the stage).
- **The live tests carry no configured bound, delay or poll limit.** `tests/test-config.yaml` has no time key left: `test_settings.timeout`, `test_settings.timeouts.*`, `test_settings.operation_delays.*` and every case's `params.operation_delays.*`, the ATC case's `poll_interval_ms` and `poll_timeout_ms`, the runtime case's `trace_read_retries` and `trace_read_retry_delay_ms`, and the unread `test_settings.retry_on_failure` and `max_retries` are gone, with the helpers that read them (`getTimeout`, `getOperationDelay`). Each step goes on the answer of the one before it: the ATC case polls the run until its status says finished; the debugger suite awaits a listener's long poll as the `listen` it sends, not a pause. A wait that does not end is ended with Ctrl-C (`src/__tests__/integration/README.md`, "Interrupting a run"). **Migrating:** delete those keys from your `tests/test-config.yaml`; nothing reads them (MIGRATION-24.0, "Contributors: `test-config.yaml` carries no time key").
- **The live tests' destination is the session `environment.env` names.** `tests/test-config.yaml`'s `auth_broker.abap.destination` is not read any more: the auth broker's destination — the one the live coverage suites and the live run's setup log on with — is `environment.env`'s file name without `.env`, on premise as on the cloud (`testDestinationName`, `src/__tests__/integration/helpers/configuredSystemKind.ts`). The template called the field cloud-only, while the coverage suites refused an on-premise run without it ("the test config names no destination"). **Migrating** (a contributor): delete `auth_broker.abap.destination` from your copy; a copy that named a destination only there sets `environment.env` to its session file name (MIGRATION-24.0, "Contributors: the test destination is `environment.env`'s name").
- **The tests move to `node:test`, a first wave (D27).** `npm test` (`tools/npm-test.mjs`) runs Jest over its files, then the `node:test` build (`npm run test:build`, into `.test-build/`) and the runner (`tools/run-tests.mjs`) over the files of `tools/node-test-files.json`; both run even when the first fails, and the run fails when either does. The runner takes a concurrency and has no default: `npm test` passes `2`, CI passes its own per runner kind (`npm test -- --concurrency <N>`; measured, `docs/development/tests/TESTING_GUIDE.md`). Jest runs the files still on it with 4 workers, each restarted once idle above 512 MB (`jest.config.js`; measured on a developer machine and every CI runner kind, one setting for all). The live suites (`src/__tests__/integration`, `src/__tests__/admin`) are on `node:test` and run only under the live scripts — `test:integration`, `test:coverage-family`, `test:high`, `test:live-connection`, `shared:setup`, `shared:teardown`, `shared:check` — through the runner, one file at a time, a file named by its source path: no `--runInBand`, no `--forceExit`, no `--testPathPatterns`, no Jest reporter (`build:test-reporter` and `check:test-reporter` are gone; the coverage ledger reads `node:test`'s own outcomes). A first Ctrl-C lets the running case and its cleanup finish and skips the rest; a second ends the run. New runs of their own: `npm run test:install` (the install matrix and the bin smoke test: pack, install, the npm registry; CI's `Run install tests` step) and `npm run test:retrieval` (vector retrieval through a local Ollama; not in CI) — the unit run reaches no outside service. **Migrating** (a contributor): run a live file as `npm run test:integration -- <source path>`, not `npm test -- --testPathPatterns=…`; run the install suites with `npm run test:install` (MIGRATION-24.0, "Contributors: the test scripts").
### Added

- **Access restrictions set at start** ([#349](https://github.com/fr0ster/mcp-abap-adt/pull/349)): five optional rows in every binary, each a CLI option, an `MCP_*` variable and a `restrictions.*` YAML key, none with a default — `--deny-actions` (a tool, a prefix of tools, one value of a compact tool's dispatching argument, an ADT code on `HandlerActivate` / `HandlerGet`, `HandlerGetData.sql`; left out at registration, from the listed schema, its description and its search text), `--allowed-packages` (`ZFOO`, `Z*`, `ZFOO/**`), `--allowed-requests`, and `--denied-tables` or `--allowed-tables` (the data tools only, when served; while either is configured, a table argument that is not one table name — an alias, a join, a list — is refused `table_not_allowed`). A malformed entry, or both table lists, stops the start. Nothing configured, nothing changes. See [Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md).
- **The checks are a strategy:** `IAccessChecks`, `IPackageReader`, `AccessCall`, `AccessVerdict`; `listedAccessChecks` (names and prefixes, reads nothing) and `packageTreeAccessChecks` (also `/**`, reading each super package on the call's connection); `accessChecksFor`; `accessChecks` on `BaseMcpServer` / `EmbeddableMcpServer` and `HandlerExporter`, checked once per call before its connection is taken, on every registered path. A refused call runs no handler, sends nothing of its own and takes no batch number.
- **Four refusal codes**, only when configured: `package_not_allowed`, `package_tree_unreadable`, `request_not_allowed`, `table_not_allowed`.
- **`HandlerExporter`'s `deniedActions`**, `withoutDenied`, `unmatchedEntries`, `parseDeniedEntry`, `registryOf(…, denied)`, `ACCESS_RESTRICTION_ROWS`, `readAccessRestrictions`, `accessStartLine`.
- **The start line** `[MCP] Access restrictions: none` (or the rows read, their counts, `(package tree read)` and the deny entries that match nothing in the binary), once per process.
- **`GetObjectDraft`** (read-only, every binary but legacy) and **`HandlerGet` `part: 'draft'`**: whether an object holds an unactivated change and whose — per part (the source or metadata; a class's includes) `none`, `own`, `other` or `undetermined`, with `changed_at`, `age_seconds` and the three ETags, and `has_draft`. Recorded in batch mode. Types read and not offered: [Access restrictions](docs/user-guide/ACCESS_RESTRICTIONS.md#getobjectdraft-and-handlerget-part-draft).
- **Streamable HTTP and SSE listen on a port the system chooses: `--port=0` / `--sse-port=0`** (`MCP_HTTP_PORT`, `MCP_SSE_PORT`, YAML `http.port`, `sse.port`): `0` was refused (1-65535); it now binds a free port, and the listening line names the port bound (`[StreamableHttpServer] Server started on <host>:<port>`, `[SseServer] …`), where it named the configured one. An embedder reads it from `StreamableHttpServer.listeningPort()` / `SseServer.listeningPort()` (new; undefined before the start, after the stop and on an external app). The login callback port (`--browser-auth-port`) stays 1-65535: an identity provider registers it. The tests launch every HTTP and SSE server on port 0 and read the port it announces, so no test binds a port it chose before the server did.
- **stdio can start without its SAP system: `--deferred-logon`** ([#353](https://github.com/fr0ster/mcp-abap-adt/issues/353)): `--deferred-logon` / `MCP_DEFERRED_LOGON` / YAML `deferred-logon` (opt-in; the parameter beats the variable, the variable the configuration file; the destination's `.env` is not read for it). The start checks the configuration as before — the connection type and the system type are still required — but contacts no SAP system and logs on nowhere: it writes `[MCP] Destination "<d>": the logon is deferred to the first tool call (deferred logon)`, opens the transport and lists the tools of the declared system type. The first tool call that needs the connection makes it. Every failed build of the instance's connection — the first call, every call while there is none, every rebuild — whose thrown value the failure reader does not read, carries no SAP answer and has a listed code is answered `{ "error": "no_connection", "message": "no connection to the SAP system: the connection failed (<CODE>); the next tool call tries again" }`, the code one of the start line's (Node's network codes, interfaces-auth's TLS failure codes; `src/lib/auth/connectionCause.ts`), never the URL, host, port or a credential. One attempt per call, shared by calls that arrive while it runs: no retry, no polling, no timer. A refused credential, an answer of SAP and an RFC logon failure (named by its RFC key) are answered as before. A request on a connection already made that reaches no answer — a handler's failure carrying no response and a cause code `IAdtError.connectionCause` names (`@mcp-abap-adt/interfaces-adt` 27.1, kept by `@mcp-abap-adt/adt-clients` 45.1: Node's seven network codes, no TLS code) — answers `no_connection` the same way, read from that code, never from the message; one attempt, no resend (`StdioServer.readAdtFailure`, read by `answerFailure` inside the call's scope, `src/lib/adtFailureReading.ts`). Without the flag nothing changes: the start logs on and exits `1` when it fails (`server-runtime/src/stdio/launcher.ts`, `StdioServer.ts`).
- **`--restore-session`** (`MCP_RESTORE_SESSION`, YAML `restore-session`): with `--deferred-logon` the destination's leftover session is no longer taken up on its own — the first call logs on and the leftover stays for `ListLeftoverSessions` / `LogoffLeftoverSession` — unless `--restore-session` is stated: then the first tool call takes it up as a start does (a failed take-up gives the file back for the next call; `BaseMcpServer`'s new `restoreAtFirstBirth` option, `birthEntry`). Stated, `true` or `false`, without `--deferred-logon`, it stops the start, exit `1`: `<form> needs --deferred-logon: a start without it takes up the destination's leftover session on its own`. The `--conf` template leaves it unstated (`Parameter.unstatedInTemplate`, `src/lib/config/authParameters.ts`).
- **The stdio start line names the network or TLS cause** ([#353](https://github.com/fr0ster/mcp-abap-adt/issues/353)): `Destination "<d>" could not be connected at start: <class>` adds the thrown value's `code` in parentheses when it is one of Node's network codes (`ECONNREFUSED`, `ECONNRESET`, `EPIPE`, `ENOTFOUND`, `EAI_AGAIN`, `ETIMEDOUT`, `EHOSTUNREACH`, `ENETUNREACH`; `EPIPE` is the system cutting the connection while the request was written — measured on macOS, where a connection reset at accept fails the write so) or a TLS failure code of `@mcp-abap-adt/interfaces-auth`'s `TLS_FAILURE_CODES` — so a stopped system, a wrong host and a certificate problem no longer read the same. Any other code adds nothing; the code is read guarded (a throwing getter reads as absent) and compared as a string; the error's message, the URL and the host never appear (`server-runtime/src/stdio/launcher.ts`, `startConnectionWords`).
- **`SearchSource`'s `scanned.objects_with_hits`:** the objects with at least one hit in `results` (DO17).
- **`SearchSource`'s strategies are the embedder's** (the owner, DO22, DO24): `sapAnswerStrategy` — what a SAP answer to a failed read leads to (`'skip' | 'end' | 'throw'`, asked once per SAP answer with its place; only SAP answers reach it) — and `lineMatchStrategy` — which lines of a source are hits — are optional options of `EmbeddableMcpServer` (and of `StdioServer`, `StreamableHttpServer` and `SseServer`) and of `HandlerExporter` (on `getHandlerEntries()` and `registerOnServer`; on `createRegistry()` the hosting server's apply). Their contracts (`SapAnswerStrategy`, `SapAnswerPlace`, `SapAnswerDecision`, `LineMatchStrategy`, `ScanInput`, `ScanHit`, `ScanResult`) and the shipped `skipSapAnswers` and `substringLineMatch` are exported from `@mcp-abap-adt/lib/embeddable`; the launchers pass the shipped ones, and without the options the search behaves as shipped.
- **`SearchSource`'s `answer`, `max_hits` and `truncated.by_max_hits`** (the owner, DO23): `answer` sets what each hit is answered as — `snippets` (the default: line and snippet), `lines` (the line, no snippet) or `objects` (one entry per object and include, with `hits`, the number answered). `max_hits` limits the hits of the whole answer, counted in the scan's order after `max_hits_per_object`: reached, the scan stops reading, and `truncated.by_max_hits` (present when `max_hits` is given) is true when anything was left. Where the reads go in ADT batch envelopes the stop takes effect at a batch of 300 targets, and `scanned.sources` counts that batch's sources, those read past the stop included.
- **Public surface:** `ToolArgs`, `invalidArgumentsWords` (`@mcp-abap-adt/lib`, `@mcp-abap-adt/lib/handlers`); `READ_DEFINITIONS` (`@mcp-abap-adt/lib/handlers/read`); `ResponseText`, `child`, `childAt`, `isElement`, `isList`, `Element` (`@mcp-abap-adt/lib/utils`); `jsonOf`, `child`, `isElement`, `isList`, `Element` (`@mcp-abap-adt/lib/compact-shared`); `packageManifestOf`, `PackageManifest`, `textValue`, `numberValue`, `flagValue`, `listValue`, `wordValue` (`@mcp-abap-adt/lib/config`); `debugState`, `PlacedBreakpoint`, `BREAKPOINT_ITEM`, `BREAKPOINTS_WORDS`, `LINE_WORDS`, `SETTINGS_OBJECT` (`@mcp-abap-adt/lib/debugger`); `SYSTEM_TYPES` (`@mcp-abap-adt/responsible-rules`).
- **`GetObjectOutline`** (read-only, on premise and on ABAP cloud): the components of a class, an interface, a function group and, on premise, a program, as SAP's object structure states them — one `GET <object uri>/objectstructure`, Accept `application/vnd.sap.adt.objectstructure.v2+xml`, at the `version` asked (active by default), read by adt-strategies' `readObjectOutline`. Each component answers its name, kind, visibility and level where SAP states them, and its links: the source each points into and, for a class and an interface, its start and end line and column (lines from 1, columns from 0, end exclusive; measured against every source read back). A program's links name their target (`type=…;name=…`), a function group's only a source. SAP states no signature: a method's is the source its definition block spans. Answers `detail` terse (the tree), full (the whole reading) or raw (the document).
- **The source reads take a line range** (the owner): `GetClass`, `GetInterface`, `GetProgram`, `GetInclude`, `GetFunctionModule`, `GetFunctionInclude`, `GetDdl`, `GetMetadataExtension`, `GetBehaviorDefinition`, `GetBehaviorImplementation`, `GetServiceDefinition`, `GetStructure`, `GetTable`, and a class's include reads `GetLocalDefinitions`, `GetLocalTypes`, `GetLocalMacros` and `GetLocalTestClass` (where the outline's local components point), take `start_line` and `end_line`, each optional; `GetServiceBinding`, whose source is the parsed service document, takes none. ADT serves no part of a source (measured on premise: `Range` headers, query parameters and a fragment all answer the whole text), so the read sends its one GET as before and answers only those lines — joined as SAP joined them (CRLF stays CRLF between them), with no line end after the last — with `start_line`, `end_line` and the source's `line_count` beside them. A line that is not a whole number from 1, `end_line` before `start_line`, or a range with `part` `metadata` is refused before any request; a range outside the source is refused after the GET, naming the source's line count.
- **`HandlerGet`'s `activation_status` part can wait for the run to end** (`with_long_polling`, optional): when `true`, the status read is a long poll (`?withLongPolling=true`) that SAP holds until the activation run ends, and it answers the final status (measured on premise and on ABAP cloud). Omitted, the read answers at once, as before.

### Fixed

- **A checklist with no `activationExecuted` and only `W`, `I` or `S` messages is decided by the inactive list; a namespaced object whose uri holds lowercase percent escapes is matched ([#360](https://github.com/fr0ster/mcp-abap-adt/issues/360)).** `@mcp-abap-adt/adt-strategies` `^0.23.1` and `@mcp-abap-adt/adt-clients` `^45.5.2` (`@mcp-abap-adt/lib`; were `^0.23.0`, `^45.5.1`): an activation SAP answered with such a checklist is a success when the inactive list names none of its objects, and an error with `still_inactive` when it names them (`src/__tests__/unit/activationNotActivated.test.ts`).
- **`ActivateObjects` names each object an activation run refused, and counts objects, not messages** (`ActivateObjectLow`'s group path likewise). A run's results name the object of a message only by its `href`, a uri inside the object (`…/source/main#start=…`), never by `objName` (measured on premise and on the cloud), so the refusal named no object and counted its error messages: a run of two classes with one broken answered "refused 3 of 2 object(s)". Each message is now matched to the run's object its `href` points into — the object's uri, or that uri followed by `/` or `#`, the longest one — and carries its `objectName` and `uri`; a message with an empty `href` ("Activation was cancelled.") or one inside no object of the run carries neither. The refusal counts the distinct objects an error message is about ("refused 1 of 2 object(s)"), and where the results state `activationExecuted="false"` it says none of the objects was activated (`activationMessagesOf`, `runObjectOf` in `src/lib/strategies/activationRun.ts`; `refusedRun` in `src/handlers/common/low/handleActivateObject.ts`). `HandlerGet` `activation_results`, which reads a run by its id alone, names no object.
- **`GetSqlQuery` (compact `HandlerGetData`) sends a long one-line SQL query wrapped at 72 characters, its literals kept whole ([#350](https://github.com/fr0ster/mcp-abap-adt/issues/350)):** fixes #350: a long one-line SQL query keeps its literals whole. `@mcp-abap-adt/adt-clients` `^45.5.1` (`@mcp-abap-adt/lib`; was `^45.5.0`), whose `getSqlQuery` wraps the lines; the same release has every client class meet its `@mcp-abap-adt/interfaces-adt` 27.4 contract under `exactOptionalPropertyTypes`.
- **An HTTP session SAP's ICM ended is a lost session, not a request error ([#355](https://github.com/fr0ster/mcp-abap-adt/issues/355)).** `@mcp-abap-adt/connection` `^22.0.1` (`@mcp-abap-adt/lib` and `server-runtime`): ICM's `400` "Session Timed Out or Not Found" and "Session no longer exists" end the session as "Session not found" does, and the request fails `ADT_SESSION_REPLACED`, LOCK included; nothing is retried and no session is reopened. Any other `400` is unchanged.
- **`DebugStep` `release_debugger` over RFC frees the debugger and listens on** (compact `HandlerDebugStep` likewise). Over RFC the session the debugger frees closes the RFC conversation, which connection 22 reports as the RFC SDK's `RFC_CLOSED`; read as a failure, release answered `isError` with step `terminate debugger` and kept a stop whose connection was spent, so the following `DebugStop` failed `ADT_NOT_CONNECTED` (measured on premise over RFC, with connection 22 and without this reading). `RFC_CLOSED`, read from the verdict's `rfc` field (`@mcp-abap-adt/adt-clients` 45.3) and never from its message, is now the freed answer, as HTTP's plain ICF 500 is: the stop is dropped with no further request and the session listens on. Every other failure, RFC or HTTP, stays a failure (`src/lib/debugger/DebugSession.ts`, `releaseDebugger`).
- **`CreateDomain` and `UpdateDomain` write the description on the domain, never on its package.** On ABAP Cloud the read-back of a freshly created domain carries no `adtcore:description` on `doma:domain` (measured), and the patch set the first attribute of that name in the document: the `adtcore:packageRef`'s. The domain's own was never sent, SAP refused the PUT with `SWB_TOOL 019` ("The description is missing for …"), and the domain stayed without type and length, so a data element on it could not be activated. The description is now set on the root `doma:domain` and added when it is missing — by adt-clients' `patchDomainDocument` (see "Changed — the ADT dependencies").
- **A failed write's `request.url` names no lock handle.** The url of a request sent under a lock carries the handle as its `lockHandle` query parameter, and the failure's `request` was rendered with it into the answer and from there into logs; the parameter is now left out (any case, any position), the rest of the url as it was sent. A handle the caller needs is still named where it is the answer's subject (`left_locked`'s `lock_handle`).
- **An activation SAP answered with an empty `200` is answered as activated, at every detail and on both paths** (measured on SAP_BASIS 7.40 over RFC: `ActivateObjects` on two programs activated them and answered `projection_failed`, "the terse projection produced no value for ActivateObjectLow"). An empty `200` is an activation (fr0ster/mcp-abap-adt#351, owner's Q1 (a)), as `analyseActivation` already read it; the projection now does too: an activation's answer is a union of its two success forms, the checklist and the empty `200` (`ActivationAnswer`, `projectActivation` in `src/lib/strategies/projections.ts`), each with its terse answer — `{ "activated": true }` for the empty one — and a form without one fails the type check. `full` answers the same for an empty `200` (there is no parse), `raw` the empty body. Every per-object activation tool and the group path use it. An answer of the shared activation handler names the tool that was called (`ActivateObjects`, `ActivateObjectLow`, `HandlerActivate`), not `ActivateObjectLow` for all three.
- **#2 — the function-module tools refuse a function group that does not hold the module.** SAP ignores the group segment of a function module's address: through another group's address the module was read, locked, written, activated and deleted (measured on premise). Every tool that addresses an existing module through a group now reads the module's metadata first (one `GET`, the working area) and refuses a group other than the one its `adtcore:containerRef` names (`code: "FUNCTION_GROUP_MISMATCH"`, step `check function group`), with nothing else sent: `GetFunctionModule` (part `metadata`: that read is the answer), `UpdateFunctionModule`, `ActivateFunctionModule`, `DeleteFunctionModule`, `CheckFunctionModule`, `GetFunctionModuleVersions`, `GetObjectVersions` (`function_module`), `RunFunctionModuleUnitTest` (runner `sync`; runner `async` when `function_group_name` is given), `ActivateObjects` (every `FUGR/FF` entry), `GetWhereUsed` (every `GROUP|FM_NAME`, before any scope, reference or batch request; compact `HandlerSystem` `where_used` is its call), and compact `HandlerGet`, `HandlerUpdate`, `HandlerActivate`, `HandlerDelete`, `HandlerDeletionCheck`, `HandlerCheckRun`, `HandlerLock` and `HandlerUnlock` for `FUNCTION_MODULE`. A failed metadata read is SAP's answer as it came, with that step and its T100 key (a module that does not exist: `404` keyed `FL 110`, measured on premise and on the cloud). A create names a module that does not exist yet and is not checked. Those calls leave batch mode (their request waits on the metadata answer); an empty `objects` list counts as `HandlerActivate`'s single form there too. Migrating: `docs/MIGRATION-24.0.md`, "Callers of the function-module tools".
- **#3 — `GetUnitTestResult` answers a run SAP does not know at once, and the run tools read a run's status before they wait.** `GetUnitTestResult` and the waiting run tools (`RunAbapUnit`, `RunUnitTest`, `RunProgramUnitTest`, `RunFunctionGroupUnitTest`, `RunFunctionModuleUnitTest`, `RunCdsUnitTest`, with `wait` true or left out) long-polled the run's status from the first read, and SAP holds a long poll for a run id it does not know about 307 s before it answers `NOT_STARTED` (measured on premise), so the call lasted that long. The status is now read first without long polling (`GET /abapunit/runs/{id}`, answered at once), and only a run SAP answers `RUNNING` is long-polled (`?withLongPolling=true`), read again after each answer until SAP answers otherwise, with no limit and no timer of ours. `FINISHED` reads the result; `NOT_STARTED` (SAP's answer for an unknown run id, measured on premise and on the cloud) is answered with the run id at once; any other status, or none, is an error at step `read status` stating the status document SAP sent — it was answered as `{ success: true, run_id, status }`. Compact `HandlerUnitTestResult` still reads only the result. Migrating: `docs/MIGRATION-24.0.md`, "Callers of `GetUnitTestResult` and the run tools".
- **#4 — a write, a delete or an unlock under a `lock_handle` is sent only under a handle this instance's `HandlerLock` issued, on every transport.** SAP releases the locking session's lock on an `UNLOCK` whatever handle it names (an `UNLOCK` with an invented handle answered `200` and released the lock, measured on premise), so the check is the server's. Only the Streamable HTTP instances kept the handles their locks issued; on stdio and SSE every handle passed. Now the stdio instance and each SSE connection's instance own their held locks as each Streamable HTTP instance does: `HandlerLock` keeps the handle it answered (and answers the instance's `state_handle`), and compact `HandlerUnlock`, `HandlerUpdate` and `HandlerDelete` (the emptied includes) refuse a handle the instance does not hold, sending nothing — an unknown handle and another instance's in the same words: on Streamable HTTP they name the `state_handle` that routes a call to its instance; on stdio and SSE, which route nothing by it, they say a lock handle works only in the server instance whose `HandlerLock` issued it. `HandlerUnlock` releases the handle, so a second unlock with it is refused. When the idle bound ends the state of an instance that holds a lock (SSE), the instance's SAP session is logged off with it — the logoff releases the lock (measured), which otherwise outlived its handle until the stream closed — and the next call logs on afresh; a package lock's own session goes the same way. Every `BaseMcpServer` instance owns its held locks (`heldLocks`, else its own; `EmbeddableMcpServer` takes the option too); a handler group registered on a plain `McpServer` has none, and there `HandlerLock` is refused, sending nothing, and so is every call under a `lock_handle`. Migrating: `docs/MIGRATION-24.0.md`, "Callers of the lock tools: a lock_handle is checked on every transport".
- **#348 — a created object's original language is the one given (or the session's), sent as the logon language SAP takes it from.** Every create that takes `master_language` describes it as it works: "Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies." It said the language defaulted to `EN`.
- **#8 — a create body escapes what it writes into an attribute** (description, name, package, references, responsible): a description holding `&`, `<`, `>`, `"` or `'` makes a well-formed create, read back whole.
- **#22 — a validation sends no `description` it was not given** (domain, data element, …): it sent `description=undefined`.
- **#9 — `CheckTable` and `CheckTableLow` check the `ddl_code` given:** the source goes with the check run as the structure check's does; it was accepted and dropped, and its description said so.
- **`RuntimeGetProfilerTraceData` `statements` sends `auto_drill_down_threshold` as given:** `0.1` went out as `0`.
- **#3 — an ABAP Unit run id is one path segment:** `HandlerUnitTestStatus` and `HandlerUnitTestResult` (and the run tools that read a run) percent-encode it in `/abapunit/runs/{id}` and `/abapunit/results/{id}`; an id holding `/`, `?`, `#` or `%` was sent raw.
- **A run id of exactly `.` or `..` is refused before anything is sent** — it is a path step, not a run — and the tool answers the refusal (`An ABAP Unit run id of "…" is a path step, not a run: nothing was sent.`).
- **`GetUnitTestResult` takes `with_navigation_uris` and `format`**, as `GetCdsUnitTestResult` declares them; the handler read both and the schema dropped them, so neither could be asked for over MCP. Both optional.
- **Compact `HandlerUnitTestResult`, `HandlerCdsUnitTestResult` and `HandlerCreate` take `detail`.** Their handlers read it and the schemas did not declare it, so a call over MCP always got the terse answer; `HandlerCreate` takes it for every type.
- **`GetEnhancements` takes `program`, `include_nested`, `detailed` and `max_includes`.** The handler read them and the tool's schema did not declare them, so its parse dropped them and a call over MCP never reached them: an include's main program could not be given, and the nested read and the detailed answer could not be asked for. Each is declared now, optional, as the handler reads it (`max_includes` an integer, 50 by default).
- **`GetEnhancements` with `include_nested`: the partial answer** after the walk of the includes threw carries `isError: false`, as every other answer does; it carried no `isError`.
- **`UpdateDomainLow` and `UpdateDataElementLow` read their `properties` member by member.** Each change is written as the patch writes it — text, a length or a count as a number or text, a domain flag as a boolean or text, `null` clearing a domain's conversion exit or value table, a domain's fixed values as a list. A member given as `null` that names no clearing (a domain flag, say) was written into the document as the text `null`, and a type name given as a number failed the call; a member of no such kind is left out now.
- **Compact `HandlerGet` refuses a `part` it does not read at its entry.** A part outside its list — reaching the handler past the schema, as an embedder's direct call could — was read as `urls`, so a service binding answered its URLs for any such part. The handler now takes its schema's output (owner's decision (a)): such a part is refused by the tool's schema at the entry (`defineTool(...).call`), in the schema's words, and nothing is sent; an embedder calling the handler directly parses with the schema first (MIGRATION-24.0). A call over MCP is unchanged: the schema refused such a part already.
- **Batched reads keep the connection's system kind.** A read in an ADT batch envelope (`ListTransports`, `DescribeByList`, `GetWhereUsed`, the package walks and the other batched reads) and a call recorded in a communication batch run on a view of the call's connection, and the view carried no kind: on a connection whose system kind is declared — a server's `systemType`, an embedder's — and not taken from the environment, they were refused with `system_type_required`. The view now has the connection's kind, and none when the connection has none.
- **On-premise systems with JWT authentication were refused program create, update and activate:** the server took the credential type for the system kind. The declared system kind decides what is offered.
- **A group activation waits for its run until SAP ends it** (`ActivateObjectLow`'s group path, `ActivateObjects`, and the test include a unit-test write activates with its group). The run's status is re-read with long polling — a read SAP holds until the run ends — with no attempt limit and no interval; it stopped after six reads with a second between them, and a run still going was answered `activated: null` ("has not settled yet") or, for the unit-test write, as a failure on our side.
- **An activation wait ends on a status it cannot read.** Only `running` (the status measured while a run goes on) is read again; `finished`, `error` and `failed` end the wait as before. Any other answer — no status, an empty one, or one not known to mean either — ends it as a failure that names the status as SAP sent it ("no status" when there is none), and the run's results are not read. Such an answer used to be read as "still running" and read again.
- **DeleteFunctionModule, DeleteFunctionInclude, DeleteServiceDefinition and DeleteServiceBinding left an existing object in place and answered success when SAP's deletion check worded it 'does not exist'; the delete is now sent whenever the check permits it.** Measured on premise: the check answers `isDeletable="true"` with W "<name> does not exist" for an existing function module, function include, inactive service definition and inactive service binding, and the delete then sent deletes it. The delete's own answer is relayed; a delete SAP refuses is named by its T100 key (e.g. `SWB_TOOL 029`).
- **Every checked delete sends the delete once the deletion check permits it** — `DeleteBehaviorDefinition`, `DeleteBehaviorImplementation`, `DeleteCdsUnitTest`, `DeleteClass`, `DeleteDataElement`, `DeleteDdl`, `DeleteDomain`, `DeleteFunctionGroup`, `DeleteFunctionInclude`, `DeleteFunctionModule`, `DeleteInclude`, `DeleteInterface`, `DeleteMessageClass`, `DeleteMetadataExtension`, `DeletePackage`, `DeleteProgram`, `DeleteServiceBinding`, `DeleteServiceDefinition`, `DeleteStructure`, `DeleteTable`, `DeleteTableType` — and answers the delete's document (`deleted`, `object`, SAP's message). A permitted check that worded the object "does not exist" used to end the call as a success, `deleted: false` with `deletable: true`; an object already gone (deleted earlier, its directory entry waiting on an open request) now gets SAP's answer to the delete — a refusal such as `SWB_TOOL 029`, or W "Release transport … to remove the object directory entry". A check that refuses (`isDeletable="false"`, or a typed `E` beside `isDeletable="true"`, as for a missing function module) still ends the call with only the check sent. A delete's answer no longer carries `deletable` (MIGRATION-24.0).
- **SAP's answers are judged by key, not by words.** `CreateFunctionGroup` reads the group back after its interface `400` when SAP names it by its T100 key (`EC 304` or `EC 408`), in any logon language; another `400` worded alike is the answer. The dump reader (`RuntimeGetDumpById`) takes the termination link by its exact relation (`http://www.sap.com/adt/relations/runtime/dump/termination`). A network failure is told by the error's code (`ENOTFOUND`, `ECONNREFUSED`, `ETIMEDOUT`) and the host by the `hostname` Node's resolver error carries, not by the message's words. An SDK `McpError` from an external handler group answers its own words, cut by its code's prefix; any other message is answered as it came. The start's words for connection's refusal of an RFC address it cannot dial are recognised by asking connection about the configuration, not by comparing messages. A gate (`noProseMatching`) refuses a string search or an equality comparison on SAP's error text and on the text a reader extracted (an error's message or body, a message's text, a parsed document's text node), recognised by type and flow in the production sources. Its reach: a successful answer's body is read as a document and is not checked, and a value reaching the call through a path the scan does not follow — another module's object, an untyped (JavaScript) value — is left to review.
- **SAP's XML answers are read with the XML parser, not searched as text.** Every reader that searched a document with a pattern reads it through fast-xml-parser (the server's `parseStructure`, or adt-strategies' `readSearchHits` for the enhancement search): the lock handle (where adt-clients reads it, `asx:abap/asx:values/DATA/LOCK_HANDLE`), an activation run's status, messages and `activationExecuted`, the dumps feed's next page and the feeds' query variants, a service binding's facts and its service URLs, the AMDP debugger's HANA session and event bodies, a class's include types (`GetIncludesList`), the types a where-used scope offers (`GetWhereUsed` `enable_only_types`), a report's package (the unit-test include), an include's main program, and the enhancement readers (`GetEnhancementSpot`, `GetEnhancementImpl`, `GetEnhancements`). The recorded answers read as before; an attribute quoted with apostrophes, an entity or character reference (`&amp;`, `&#39;`, `&#x26;`), CDATA, a comment or a `>` inside an attribute value now reads as XML says (a CDATA source reads with LF line ends, as XML reads them). The readers match names by prefix, as SAP spells each document, not by namespace URI. `GetEnhancements` names a source outside any `enh:enhancementImplementations` by the element it sits in; it was named after the first tag before it mentioning "enhancement" with a `name=`, typically the root through its `xmlns:enh` (two such sources under a root named `ROOT` were `ROOT`, `ROOT`; they are their own `A`, `B`). The AMDP debugger's event body (`readAmdpEvents`, public through `@mcp-abap-adt/lib/debugger`, and `AmdpDebugWait`'s raw answer) is the `mainResponse` element built back from the parse: the same XML, with an apostrophe in an attribute value written `&apos;` and an empty element written `<a/>`. The read-modify-write updates (domain, data element, package, table type, function group, message class) patch the parsed document and build it back with fast-xml-parser's builder: the document comes back as it came but for the values changed, an apostrophe in an attribute value written `&apos;` (the same XML), and a patch that finds no target still refuses before anything is sent. A read that is not well-formed XML — one cut short, which the parser alone would close into a complete-looking document — is refused (`XmlPatchError`, checked with fast-xml-parser's validator) before anything is patched, and so is a block's new content that is not a well-formed element. A domain's fixed values are built with the XML builder, so `&` and `<` in a value are written as `&amp;` and `&lt;` (they went out raw).
- **`SearchSource` reads every source at the asked `version`.** A function group's includes and modules were read `active` whatever was asked; every read passes the call's `version` now, and the description no longer says they are active only.
- **`SearchSource` loses no readable source.** A function group's child that failed ended the group's reads; the group's later sources are read now and their hits answered (the failed one is skipped, DO17). Past `max_hits_per_object` an object's sources are still read — only the hits are capped. Function modules named `VIEW…` are scanned (they were skipped by name).
- **`SearchSource` reads each source once per call.** A source two objects name (an include two function groups list) is sent once, on the sequential path too, and answers both objects.
- **A `SearchSource` package mask is resolved completely** (the owner, DO12). One quick search of up to 1000 packages cut a larger mask without a word; the quick search's `maxResults` is doubled now until the answer holds fewer packages than asked for, on the batched path (a search phase per round) and the sequential path alike. `?` is a wildcard and `+` a literal character.
- **A refused or missing type node or subpackage excludes only its branch** in `SearchSource` (the owner, DO19): the package's other type nodes, subpackages and objects are walked and searched (it ended the package's whole walk). The other walking tools keep their answer.
- **A lone CR ends a source line.** The source lines the server reads — the `INCLUDE` statements `GetIncludesList` follows, the includes `GetStructuresList` embeds and the lines `SearchSource` numbers — end at CR LF, LF and a lone CR; a lone CR used to join two lines into one, so the second statement was not read (and a hit's line number counted them as one). The `expose` and association statements `GetServiceBindingPreviewUrl` reads are read word by word, any case, across line ends, as before. Keywords are compared in ASCII case only: a Unicode letter that case-maps onto an ASCII one (the Kelvin sign, `ı`, `ſ`) is not read as one.
- **`CreateProgramUnitTest` reads the report statement by statement** to see whether it already pulls the test include in: statements split at the period outside comments and literals, so `INCLUDE ztest.` over several lines (`INCLUDE` / `ztest.`, `INCLUDE ztest` / `.`) is found, and so is `INCLUDE ztest IF FOUND.`, which the old check did not count — such a report now gets no second `INCLUDE`. A period, `INCLUDE` or `"` inside a text, string or template literal is not read as a statement.
- **The AMDP debugger's documents decode character references** (`&#39;`, `&#x26;`) as the other readers do (`parseStructure`): a data preview value or a variable holding one read it as written.
- **A failed request answers SAP's answer only when it carries one.** A thrown request's `response` is read by its shape: an integer `status` and an object of `headers` make it SAP's answer (`statusText` may be absent); a `response` without them — a status given as text, no headers, a value that is no object — no longer reaches the answer as SAP's (no `status`, no `raw_body`).

## [23.1.0] - 2026-11-03

A minor: the stored ATC results. The eighteen packages are at 23.1.0, every sibling range at `^23.1.0`; `@mcp-abap-adt/adt-clients` `^42.1.0`, `@mcp-abap-adt/adt-strategies` `^0.18.2`, `@mcp-abap-adt/interfaces-adt` `^25.1.0`.

### Added

- **`ListATCResults`** (core and core-ro, every transport; on premise and ABAP cloud): lists the ATC results the system holds, newest first (`GET …/atc/results`). `created_by` is required — a user name, or `*` for every user (SAP refuses a list without it, `400`); `central_only: true` lists central results only; `age_min` / `age_max` bound the age in days. Without ages SAP applies a window of its own, which moved between two days on premise (26 central results on 2026-11-02, none on 2026-11-03, while ages 0–3650 listed 159), so a list to rely on states its ages. Answers `results`, each with `display_id`, `title`, `check_variant`, `run_series` (absent when empty), `created_at`, `by_priority` and `failures`. SAP takes no count; the ages bound the list.
- **`GetATCResult`** (the same binaries and systems): reads one stored result by its `display_id` (`GET …/atc/results/{displayId}`) and answers its `title`, `check_variant`, `created_at`, `objects_checked`, `by_priority` and `findings`, each finding as `GetATCFindings` reads a worklist's (`detail` terse, full or raw). The counts are the findings': the result's own aggregates read zero while it holds findings (measured). An unknown Display ID answers SAP's `404`.

## [23.0.2] - 2026-11-02

A patch. The eighteen packages are at 23.0.2, every sibling range at `^23.0.2`; `@mcp-abap-adt/adt-clients` `^42.0.0`.

### Changed

- **`@mcp-abap-adt/adt-clients` `^42.0.0`**: a create takes its package in the type, and an absent package no longer reaches SAP as the text `undefined` (read in SAP's handlers on premise, 2026-11-02: SAP creates nothing without a package; program and include name validation refuses an empty one). The server already passed a package to every create; no request it sends with a package changes.
- **`ValidateObjectLow` and compact `HandlerValidate` `PROGRAM` require `package_name`**, refused before anything is sent (`Program validation requires package_name`), as an include already did: SAP's program validation refuses an empty package (SEDI_ADT 003). `HandlerValidate`'s description names it, `PROGRAM(object_name*, package_name*)`; `ValidateObjectLow`'s `package_name` description says where it is required and that elsewhere it serves a name in a namespace.

## [23.0.1] - 2026-11-02

A patch: an include's main programs, on premise. The eighteen packages are at 23.0.1, every sibling range at `^23.0.1`; `@mcp-abap-adt/adt-clients` `^41.0.0` (its handlers typed by the values their slots answer, no casts — no request or answer of the server changes), `@mcp-abap-adt/adt-strategies` `^0.18.1`, `@mcp-abap-adt/interfaces-adt` `^25.0.2`.

### Added

- **`GetMainPrograms`** (full set, on premise): reads the main programs of the include named by `include_name` in one request (`GET …/programs/includes/{name}/mainprograms`) and answers `main_programs`, a list of `{ name, type, uri }` — a program (`PROG/P`), or for an include of a function group the group (`FUGR/F`: `LSVIMTOP` answered `SVIM`); an include no program includes directly answers an empty list (measured on premise, 2026-11-02). The ABAP cloud table lists no `mainPrograms`, so the tool is not offered there.
- **Compact `HandlerGet` INCLUDE `part: 'main_programs'`**, the same read, on premise. `HandlerGet`'s `part` now lists `main_programs` only on premise; on ABAP cloud its schema and the parts a refusal names leave it out. `compactGetSchemaFor` (`@mcp-abap-adt/lib/compact-shared`) takes, as an optional second argument, the members whose `main_programs` part is served (`COMPACT_MAIN_PROGRAMS`, new).

## [23.0.0] - 2026-11-02

A major ([#336](https://github.com/fr0ster/mcp-abap-adt/pull/336)): the server writes program includes (on premise) and table types (on premise and on ABAP cloud) — twelve full-set tools (five for the include, seven for the table type), the compact members `INCLUDE` and `TABLE_TYPE` — and the include leaves `CreateProgram`. Beside it, an embedder that registers the `./handlers` groups on an `McpServer` of its own gets the variant its groups state, for the listing and for every call, and `HandlerExporter` registers its tools on such a server with a connection per call. Every breaking item has its **Migrating:** note, and [the 23.0 migration note](docs/MIGRATION-23.0.md) collects them. The eighteen packages are all at 23.0.0, every sibling range at `^23.0.0`; the ADT dependencies move to `@mcp-abap-adt/interfaces-adt` `^25.0.0`, `@mcp-abap-adt/adt-clients` `^40.0.1` and `@mcp-abap-adt/adt-strategies` `^0.18.0`, and every read the server sends states which version it reads.

### Changed — breaking for a reader of an object's document or source: every read states its version

- **Every read the server sends names its version** (`active`, `inactive` or `workingArea`); none is left to a default. adt-clients 40 sends exactly the version it is given and none when none is given, and ADT answers a read without a version from the working area — the inactive version where one exists (measured on premise, 2026-11-01). The server's client contract requires the version on every read, so a read without one does not compile, and a test runs every served tool and requires a version on every object read it sends.
- **A `Get<Type>` with `version` reads its metadata part at that version too, `active` by default, as the schema declares.** For a class, interface, program, include, table, structure, CDS view, behavior implementation, function module, metadata extension, domain, data element and function group (`GetClass`, `GetInterface`, `GetProgram`, `GetInclude`, `GetTable`, `GetStructure`, `GetDdl`, `GetBehaviorImplementation`, `GetFunctionModule`, `GetMetadataExtension`, `GetDomain`, `GetDataElement`, `GetFunctionGroup`, and compact `HandlerGet` for the same members) 22.0.x sent the metadata read without a version — adt-clients 39 sent none for these — so an object with an inactive version answered its inactive document. `GetServiceDefinition`, `GetBehaviorDefinition` and `GetFunctionInclude` (adt-clients 39 sent `active` for a metadata read without a version) and `GetPackage` (it passed its own) send what they sent. Two source reads change the same way: `GetMetadataExtension`'s (adt-clients 39 sent `active` as no version) and `GetInclude`'s without a `version` (22.0.x passed none). **Migrating:** pass `version: 'workingArea'` (or `'inactive'`) for the document being edited.
- **A read tool without `version` reads the active version, and its description says so.** Where 22.0.x sent no version, this is a change: `GetMessageClass`, `GetMessageClassMessage`, `GetServiceBinding` (both parts), `GetServiceBindingPreviewUrl` (the binding), `GetEnhancementSpot`, `GetEnhancements` (the probes of a host whose type is not given), `GetIncludesList`, `ListFunctionModules`, `ListFunctionGroupIncludes`, `GetObjectNodeFromCache` (the cached `OBJECT_URI`), and `SearchSource`'s reads of a function group's includes and modules (as its description always said). `GetEnhancementImpl`, `GetPackageTree`'s package metadata and `GetServiceBindingPreviewUrl`'s service definition read active as before.
- **The listing reads keep 22.0.x's request, now stated:** `GetTypeInfo`'s lookups and the descriptions the walks read (`GetObjectInfo` with descriptions) read the working area — an object that exists only inactive keeps its description and is still found — and `active` for a service definition, behavior definition, function group include, package and access control, as adt-clients 39 sent for those.
- **The writes name the versions they read:** the document a write patches is read from the working area (`workingArea`, what a read without a version answered; a package's `active`, as before); the long-polling wait after a write reads `inactive`. No request is added or removed, except the one read of the table-type writes after a successful activation (below).

### Changed — breaking for a reader of a walk's descriptions: a description only when asked for

- **Without `include_descriptions`, no walk answers an object's description, on either path.** `GetObjectInfo`'s leaves and the objects of `GetPackageContents`, `GetPackageTree` and compact `HandlerGet` `PACKAGE` part `contents`: the batched path never took one (inside an envelope a node structure part can carry another part's description), but the sequential path — a system without the communication batch — passed on the description SAP sends in a node structure unasked, so the same call answered differently by path (measured on premise and on ABAP cloud, 2026-11-02, also at 22.0.1). Now neither does. With `include_descriptions: true` nothing changes: the descriptions are read — from each object's metadata in ADT batch envelopes (`GetObjectInfo`), or as node structure requests sent alone, several at a time (the package walks); for `GetObjectInfo` both paths answer the same descriptions (measured on premise and on ABAP cloud, 2026-11-02). `GetObjectInfo`'s `enrich` (the description and package of every node, from a repository search) is unchanged. **Migrating:** pass `include_descriptions: true` where the descriptions are needed.

### Changed — breaking for a caller of `CreateProgram`

- **`CreateProgram`'s `program_type` no longer offers `include`.** The enum and the description name `executable`, `module_pool`, `function_group`, `class_pool` and `interface_pool`; `include` is refused by the schema before the handler runs. It never created an include: adt-clients 39 refused it before any request (`programType 'include' is not a program`). Compact `HandlerCreate` `PROGRAM` takes `program_type` as a free string (no enum), so `include` passes its schema and reaches adt-clients, whose guard refuses it before any request: the call answers that refusal, nothing sent, and a test holds it. **Migrating:** create an include with `CreateInclude` (or compact `HandlerCreate` `INCLUDE`), then write its source with `UpdateInclude`.

### Changed — breaking for an embedder that registers the `./handlers` groups on its own `McpServer`

- **A plain registration lists and calls on its groups' stated system type only.** `registry.registerAllTools(mcpServer)` and `registry.registerTool(…)` (`@mcp-abap-adt/lib/handlers`) list the variant the groups state (`systemType` of their `HandlerContext`, `HandlerExporter`'s `systemType` option) — its tool set, descriptions, schemas and search `_meta` naming only the members it offers, as a server instance lists them — and every call runs on that variant. `SAP_SYSTEM_TYPE` is not read on this path, for the listing or for a call. With none stated every definition is listed as it is, and every call that would reach a system is refused `system_type_required` before anything is sent, whatever `SAP_SYSTEM_TYPE` says. 22.0.x listed the on-premise definitions on every path and read `SAP_SYSTEM_TYPE` at call time. The binaries and `EmbeddableMcpServer` still read `SAP_SYSTEM_TYPE` when no `systemType` option is given. **Migrating:** state the system type — `new HandlerExporter({ systemType: 'onprem' | 'cloud' | 'legacy' })`, or `systemType` in your own groups' `HandlerContext`.
- **Groups that state different system types are refused when they are registered**, before anything is registered — a system type stated beside none as well (`registerAllTools` and `registerTool`): `The handler groups state different system types: <Group> states <cloud|onprem|legacy|none>, …; one registration lists one variant`. **Migrating:** state the same `systemType` in every group of one registration, or none in any.
- **`HandlerExporter.getHandlerEntries()` calls on the exporter's stated system kind only.** Each handler it hands out states the exporter's `systemType` on the call's connection before it runs — none when the exporter states none, so a call that would reach a system is refused `system_type_required`; `SAP_SYSTEM_TYPE` is not read for it. A connection you hold (built by `createConnection` from `@mcp-abap-adt/connection`) keeps the kind it was built for. **Migrating:** `new HandlerExporter({ systemType })`.
- **`ToolHandler` (`HandlerEntry.handler`) is the union of both call forms**, `ContextHandler` `(context, args) => Promise<any>` and `ArgsOnlyHandler` `(args) => Promise<any>`: code that holds a handler as two-parameter, or calls it `handler(context, args)`, no longer compiles. **Migrating:** narrow with `isArgsOnly(handler)` or call through `callInItsForm(handler, context, args, inGroupContext)` (both new in `@mcp-abap-adt/lib/handlers`).
- **`HandlerExporter` hands out no background-run tool, no debugger tool and no `background` parameter**, on `getHandlerEntries()`, `getToolNames()`, `createRegistry()` and `registerOnServer`: `GetBackgroundRun`, `ListBackgroundRuns`, `DiscardBackgroundRun`, the `background` parameter of `RuntimeRunClass` / `RuntimeRunProgram`, and the debugger tools left it. `HandlerExporterOptions` has no `includeDebug`. A background run and a debug session keep state between calls, which a server instance holds. **Migrating:** serve them with `EmbeddableMcpServer` (its `backgroundRuns` option for the store), adding `BackgroundRunHandlersGroup` and `DebugHandlersGroup` (and `RuntimeRunHandlersGroup` for the run tools with `background`) from `@mcp-abap-adt/lib/handlers` to its registry; drop `includeDebug` from the options.

### Changed — breaking for a compact caller on ABAP cloud

- **A compact write handler's schema offers on cloud only the properties its cloud members take.** On cloud, `HandlerCreate` no longer lists `program_name`, `program_type` or `application`; `HandlerUpdate`, `HandlerDelete` and `HandlerProfileRun` no longer list `program_name`. The properties this release adds for the include — `include_name` (`HandlerCreate`, `HandlerUpdate`, `HandlerDelete`) and `HandlerUpdate`'s `part` — are offered on premise only. On premise nothing else changes, and the `-ro` tools are unchanged. Each property is tied to the members that take it (the create's per-type arguments, the delete's name fields, each handler's own reads), so the schema and the refusals cannot drift. **Migrating:** none of these was taken on cloud (the members that read them are on premise only); a client that sends them anyway gets them dropped or refused by the schema.

### Changed — breaking for a caller of `@mcp-abap-adt/lib/compact-shared`

- **`compact<Tool>SchemaFor<M>` takes the tool's own members.** The twelve schema builders (`compactCreateSchemaFor`, `compactGetSchemaFor`, `compactUpdateSchemaFor`, `compactDeleteSchemaFor`, `compactProfileRunSchemaFor`, `compactValidateSchemaFor`, `compactDeletionCheckSchemaFor`, `compactLockSchemaFor`, `compactUnlockSchemaFor`, `compactCheckRunSchemaFor`, `compactActivateSchemaFor`, `compactWhereUsedSchemaFor`) constrain `M` to a readonly array of that tool's members (`COMPACT_CREATE.onprem[number]`, …) where 22.0.x took `readonly string[]`: a plain string array, or a name the tool does not offer, no longer compiles. Each builder ties every property to the members that take it, so the schema it returns lists only those properties. **Migrating:** pass the projection itself (`compactCreateSchemaFor(COMPACT_CREATE.cloud)`) or an `as const` array of its members.
- **The projection tables gain the include and the table type:** `INCLUDE` and `TABLE_TYPE` in the compact member tables, `table_type` in `VERSIONED_KINDS` and `VERSIONED_ROUTES` (the version list; the version source and diff take `VERSION_SOURCE_KINDS`, new, which has no `table_type`), and `COMPACT_WHERE_USED_ROUTES` maps `TABLE_TYPE` to the where-used code `TTYP/DA`, not a name of `TYPE_NAMES`. **Migrating:** a `switch` or a `Record` exhaustive over one of these tables handles the new members; a reader of `COMPACT_WHERE_USED_ROUTES` takes a value as a name of `TYPE_NAMES` or a where-used code.

### Changed — breaking for a reader of `tools/tool-search.json`

- **The shipped search table's compact entries group their keywords per member, and some `semantic` values are objects.** A compact tool whose `object_type` (or `target_type`) picks the object carries `members` (per member, the keywords that name it); `HandlerCreate`, `HandlerUpdate`, `HandlerDelete`, `HandlerGet`, `HandlerCheckRun` and `HandlerProfileRun` write `semantic` as `{ before, items: [{ member, text }], join, after }`. `tools/list` carries the texts of the members the tool offers on the declared system type: on cloud `HandlerCreate` has no `program` or `report` keyword and no `program` in its sentence. `toolSearchText(name, offered?)` (`@mcp-abap-adt/lib/tool-search`) answers the texts for the members offered; `toolSearchText(name)` and `toolSearchTexts()` answer the table's own, every word kept (the sentence built from the items). Six search words that named nothing the tool handles were removed: `transport` from `HandlerActivate`, `HandlerDelete` and `HandlerUpdate`, and `transport`, `service definition` and `service binding` from `HandlerCheckRun`. See [Tool search](docs/user-guide/TOOL_SEARCH.md#texts-per-system-type). **Migrating:** read the texts through `toolSearchText` / `toolSearchTexts`; a reader of the JSON file itself reads `semantic` as a string or as the object above.

### Added

- **`version` takes `workingArea` beside `active` and `inactive`** on every read tool that has it (one shared definition), compact `HandlerGet` and `SearchSource` included: the version in the working area, as ADT answers it.
- **`GetTableType` takes `version`** (`active`, the default, `inactive` or `workingArea`) and answers it; compact `HandlerGet` `TABLE_TYPE` takes it too.
- **Program includes, on premise** (the full binaries, high group): `CreateInclude` (the create alone, in `package_name`; the include is created inactive, holding the comment header SAP writes into a new include), `UpdateInclude` (`source_code` as the whole source: lock, write, unlock, and the activation when `activate` is true), `UpdateIncludeMetadata` (a metadata document as the include's whole stored metadata, under the lock), `DeleteInclude` (the deletion check, then the deletion) and `ActivateInclude`. On ABAP cloud the include is read only (`GetInclude`, compact `HandlerGet` / `HandlerDeletionCheck` / `HandlerWhereUsed` `INCLUDE`).
- **`GetInclude` reads the include's metadata too:** `part` (`source`, the default, or `metadata`) and `version` (`active`, the default, `inactive` or `workingArea`, for either part). One request each: the source as before, or the metadata document, answered `{ success, include_name, part: 'metadata', metadata }`, as `GetProgram` answers its metadata.
- **Table types, on premise and on ABAP cloud:** `GetTableType` (the metadata document, in core-ro too), `CreateTableType`, `UpdateTableType`, `DeleteTableType`, `CheckTableType` (the active version, or `version: 'inactive'`), `ActivateTableType`, and the version list `GetTableTypeVersions`; `GetObjectVersions` takes `object_type` `table_type`. Version sources are not offered for table types: SAP lists a table type's versions but answers every version source `403` "Request version for TTYP is not supported" (measured on premise 2026-11-01 and on ABAP cloud 2026-11-02), so `GetObjectVersionSource` and `GetObjectVersionDiff` do not take `table_type`. `CreateTableType` runs as `CreateDomain` does — name check, create, lock, read the document SAP created, write the given definition into it under the lock, unlock, wait for the stored document, check, and activate when `activate` is true (the default); `UpdateTableType` locks, reads, writes the given properties into the document it holds, checks, unlocks, waits and activates (default true). The definition properties are `row_type_kind`, `row_type_name`, `data_type`, `length`, `decimals`, `access_type`, `key_definition` and `key_kind`; each closed one takes only the values SAP takes, measured on premise (2026-11-01): SAP answered any other value with success and stored another, so the enum is the guard (`key_definition` takes no `keyComponents`: SAP refuses to activate it without key components, which these tools cannot set). A property left out keeps SAP's value; no definition property declares a schema default.
- **`CreateTableType` and `UpdateTableType` answer the definition SAP stored, and the version it was read at:** `stored_definition` with the eight properties as SAP wrote them, and `stored_version`. After a successful activation it is read once more, at `active` (one GET after the activation). Otherwise it is the `inactive` version the wait after the write read: `CreateTableType` with `activate: false`, a refused check or a refused activation (its check runs after the wait); `UpdateTableType` with `activate: false` or a refused activation — its check runs under the lock, before the wait, so a refused check is answered without a stored definition. The terse answer of a success is `{ result, stored_definition, stored_version }`; where the read failed, `stored_definition_not_read` carries SAP's answer to it, beside `stored_version`.
- **Compact members `INCLUDE` and `TABLE_TYPE`**, one request per call as every member: `HandlerCreate` `INCLUDE(include_name*, package_name*)` (on premise) and `TABLE_TYPE(table_type_name*, package_name*)`; `HandlerGet` `INCLUDE(include_name*)` parts `source` and `metadata` (on cloud too), `TABLE_TYPE(table_type_name*)` part `metadata` only; `HandlerUpdate` under the caller's `lock_handle`: `INCLUDE(include_name*, source_code*, part, transport_request)` and `TABLE_TYPE(table_type_name*, source_code*, transport_request)`, a table type's `source_code` the whole metadata document as given; `HandlerDelete`, `HandlerLock`, `HandlerUnlock`, `HandlerValidate` (`INCLUDE` with `package_name`, else refused `Include validation requires package_name; missing: package_name` before anything is sent), `HandlerDeletionCheck` (`INCLUDE` on cloud too), `HandlerActivate`; `HandlerCheckRun` `TABLE_TYPE` (an include has no check run); `HandlerWhereUsed` `TABLE_TYPE`, routed by its code `TTYP/DA`. One include or table type alone goes to an activation run (`{ run_id }`), as `ActivateObjects` sends it. On cloud the include's writes are not offered. Each new member is recorded in batch mode where its call is one request (`tools/batch-handlers.json`, [Batch Mode](docs/user-guide/BATCH_MODE.md)).
- **`HandlerUpdate` takes `part`** (no schema default): `source` (when absent) writes an include's source, `metadata` its metadata document, sent as given. It is taken by `INCLUDE` alone; any other type given one is refused before anything is sent (`part is taken only by INCLUDE (source or metadata); leave it out for <type>`).
- **Tool counts**, stdio / Streamable HTTP / SSE, on premise: core 269 / 269 / 267 (was 257 / 257 / 255), core-ro 71 / 72 / 70 (was 70 / 71 / 69); on cloud, stdio: core 256 (was 249), core-ro 70. Compact and compact-ro are unchanged (members only).
- **`HandlerExporter.registerOnServer(mcpServer, connectionProvider)`** (documented before, missing until now): registers the exporter's tools on an embedder's own `McpServer`, listed as a plain registration lists them for the stated `systemType`; each call awaits the provider (sync or async) and runs on the connection it returns — an already-connected connection the embedder holds; its lifetime is the embedder's — with the exporter's system kind, resolver and rules. A provider that fails is the call's answer — a credential failure as it came, else the new refusal `connection_provider_failed`, in fixed words — and the tool does not run. The [Handler Exporter guide](docs/architecture/HANDLER_EXPORTER.md) is rewritten to the real API.
- **Public surface** (`@mcp-abap-adt/lib/handlers`, unless named otherwise): `isArgsOnly`, `callInItsForm`, `InGroupContext`, `CallContext`, `ContextHandler`, `ArgsOnlyHandler`, `ConnectionProvider`, `BaseHandlerGroup.registerHandlersOnCall` and `statedSystemType()`, `CompositeHandlersRegistry.registerAllToolsOnCall` (the registry generic over its group type, default `IHandlerGroup`); `VariantToolDefinition.members`; `toolSearchText(name, offered?)` (`@mcp-abap-adt/lib/tool-search`); in `@mcp-abap-adt/lib/compact-shared`, the include and table-type members of the projections, `VERSION_SOURCE_KINDS`, `VERSION_SOURCE_ROUTES`, `VersionSourceKind` and the type `ReadVersion`.

### Fixed

- **Each system type's tools carry that system type's description.** A server registered the variant's schema but the definition's own (on-premise) description: on cloud, compact `HandlerCreate`, `HandlerUpdate`, `HandlerDelete`, `HandlerActivate`, `HandlerLock`, `HandlerUnlock`, `HandlerValidate`, `HandlerProfileRun` (and compact-ro `HandlerValidate`) described `PROGRAM(…)` members their enum did not offer, and `RunATC` named `program` and `program_include`.
- **A patched XML value holding `$&`, `$1`, `$$`, `` $` `` or `$'` is written as given.** The metadata patches inserted the value as a `String.replace` replacement string, so such a sequence was expanded (`$&` became the matched text). Every metadata patch was affected: `CreateDomain`, `UpdateDomain`, `CreateDataElement`, `UpdateDataElement`, `UpdatePackage`, `UpdateFunctionGroup`, `UpdateMessageClass` (and the compact low updates of domain, data element and package), and the new table-type writes.
- **A plain `./handlers` registration calls each handler in the form it takes.** It called every handler `(context, args)`, so an args-only handler (compact, read-only, high tools) received the context as its arguments and failed (`Cannot read properties of undefined`). Every path — the server instance and both plain paths — calls through `callInItsForm` now.
- **`CompositeHandlersRegistry.registerTool` calls a tool as `registerAllTools` does.** It handed the handler to the SDK as it was, so a `(context, args)` handler received the arguments as its context, and an args-only one ran on `SAP_SYSTEM_TYPE` instead of the groups' stated system type. It now registers through the path of the group that holds a tool of that name (`BaseHandlerGroup.registerOneTool`): the handler's call form, the group's context, the stated system type. **Migrating:** a name no group of the registry holds is refused at registration — add the tool to one of the registry's groups.
- **`CompositeHandlersRegistry.registerTool` registers a JSON-Schema definition** (on the current MCP SDK it threw `inputSchema must be a Zod schema or raw shape` for every one), converted as the group registration converts it; **`getRegisteredTools()` names only the tools a registration listed**, not the ones its variant left out.
- **The tool reference lists what the server registers** (`docs/user-guide/AVAILABLE_TOOLS.md`, `_HIGH`, `_READONLY`). Its generator parsed the handler sources as text: it missed every spread-in or shared property (`detail`, a table type's definition properties), the per-type activation tools served from `low` modules (`ActivateClass` and fifteen more) and `GetProgramVersions` / `-Source` / `-Diff`, listed five tools no binary serves (`GetUnitTest`, `GetUnitTestStatus`, `GetCdsUnitTest`, `GetCdsUnitTestStatus`, `GetCdsUnitTestResult`), and showed no parameters for the four tools with a Zod schema (`CreatePackage`, `GetPackageContents`, `GetTableContents`, `SearchSource`). It now reads the built tool sets — each tool's description, input schema (enums listed) and `available_in` as registered — and files each by the built module that holds it.
- **On a registration through `./handlers`, a `timeout` the tool refuses** (on a run mode, or an invalid one on a long read) **is refused before the call's connection is asked for**: with `registerOnServer` the provider is not called for it.

## [22.0.1] - 2026-11-01

### Fixed

- **A sync ABAP Unit run without `wait` is no longer refused** (regression in 22.0.0). `RunUnitTest`, `RunProgramUnitTest`, `RunFunctionGroupUnitTest` and `RunFunctionModuleUnitTest` with `runner: 'sync'` and no `wait` answered `wait goes with runner async … nothing was sent`. The `wait` schema declared `default: true`; the server builds each tool's zod shape from its schema, the MCP SDK hands the handler the parsed arguments, and so every call reached the handler with `wait: true`, as if the client had sent it. `wait` now declares no schema default; absent, it is still `true` for an async run, and a `wait` the client sends with `runner: 'sync'` is still refused before anything is sent. A test calls the four tools through the MCP SDK with the server's own schema conversion. `RunAbapUnit` and `RunCdsUnitTest` take no runner and answered as before.

## [22.0.0] - 2026-10-31

A major ([#329](https://github.com/fr0ster/mcp-abap-adt/pull/329)): the server takes what each tool offers and accepts from the ADT type tables of the declared system type (`@mcp-abap-adt/interfaces-adt` 24, `@mcp-abap-adt/adt-clients` 39, `@mcp-abap-adt/adt-strategies` 0.17), and fixes the gaps a user reported in 20.1.0 (ATC object types and findings, ATC in the read-only binaries, the activation descriptions). Every breaking item has its **Migrating:** note, and [the 22.0 migration note](docs/MIGRATION-22.0.md) collects them.

### Changed — breaking for every start and every embedder: the system type is declared, and it decides the tools

- **Every ADT client is the declared system type's, and nothing defaults it.** The server builds adt-clients' on-premise client (`AdtClientOnPrem`) for `onprem` (and `legacy`, which still connects as on premise) and the cloud client (`AdtClientCloud`) for `cloud`, from the kind the process declares: the kind a connection was built for, else the server's `systemType` option, else `SAP_SYSTEM_TYPE` (`--system-type`, the environment, the `--env` file, YAML `system-type`). With none declared, a tool call that would reach the system is refused `system_type_required`; an on-premise-only member called on a `cloud` connection is refused `variant_not_served`, before anything is sent. An embedder's `systemType` option is recorded for the connection it hands a tool, so `SAP_SYSTEM_TYPE` need not be set beside it. **Migrating:** an embedder (`EmbeddableMcpServer`, `HandlerExporter`, a host of its own) states `systemType` (or `SAP_SYSTEM_TYPE`); the binaries already required it for a destination.
- **stdio inspection (no destination) needs the system type too**, and lists the tools of that system type's table. A start with no destination and no system type stops before the transport opens (exit `1`): `[MCP] Inspection-only mode (no destination): the SAP system type is required, because the tools listed are those of its ADT type table — set --system-type, SAP_SYSTEM_TYPE (the environment) or system-type (YAML) to onprem, cloud or legacy; the server did not start`. **Migrating:** add `--system-type=onprem` (or `cloud`) to an inspection start, e.g. `mcp-abap-adt --system-type=onprem`; behind `mcp-proxy`, after its `--`: `mcp-proxy -- mcp-abap-adt --system-type=onprem`.
- **The Glama inspection image is two images, one per system type:** `docker/Dockerfile.inspect` is replaced by `docker/Dockerfile.inspect.onprem` and `docker/Dockerfile.inspect.cloud` (`mcp-proxy -- mcp-abap-adt --system-type=…`), and `docker-compose.inspect.yml` has the services `inspect-onprem` and `inspect-cloud`. **Migrating:** build the image of the system type you inspect; Glama's admin page keeps its own copy of the Dockerfile, which needs the same split.
- **A tool is registered only where its system type's table serves what it needs** (beside `available_in`). Compact on cloud: `PROGRAM` leaves the `object_type` enum of `HandlerCreate`, `HandlerUpdate`, `HandlerDelete`, `HandlerActivate`, `HandlerLock`, `HandlerUnlock` and `HandlerValidate` (compact-ro: `HandlerValidate`), and `HandlerProfileRun`'s `target_type` is `CLASS` alone; `PROGRAM` stays in `HandlerGet`, `HandlerCheckRun` and `HandlerDeletionCheck`. Tool counts per system type (stdio): core 257 on premise / 249 cloud, core-ro 74 / 72, compact 40 / 40, compact-ro 20 / 20. **Migrating:** on cloud, a program is read, checked, compared and unit-tested; it is created and changed on premise.
- **Each tool description and enum is its system type's.** A tool that differs per system type states, for each, the values that system type serves (`ToolDefinition.variants`); the server registers the declared one. The `[onprem only]` marks are gone: a cloud description names only what cloud serves.

### Changed — breaking for a caller that names an object type: the codes each argument accepts

Every argument that names an ADT object type is checked once, at the tool's boundary, against the codes its operation accepts on the declared system type (a projection of the type tables), and a value outside them is refused naming the list, before anything is sent: `<argument> "<value>" is not one of: <list>; nothing was sent`. The arguments and what each accepts:

- **`ActivateObjects` / `ActivateObjectLow` `objects[].type`, `HandlerActivate` `object_adt_type`:** a group activation takes the activation codes (on premise 28: `CLAS/OC`, `INTF/OI`, `PROG/P`, `PROG/I`, `FUGR/F`, `FUGR/FF`, `FUGR/I`, `DEVC/K`, `DDLS/DF`, `VIEW/DV`, `TABL/DT`, `TABL/DS`, `TTYP/DA`, `DOMA/DD`, `DTEL/DE`, `DCLS/DL`, `BDEF/BDO`, `DDLX/EX`, `SRVD/SRV`, `SRVB/SVB`, `DSFD/SCF`, `DSFI/SFI`, `XSLT/VT`, `FTG2/FT`, `AUTH`, `ENHO/XHH`, `ENHO/XHB`, `ENHS/XSB`; cloud 25, without `PROG/P`, `PROG/I` and `FTG2/FT`) or a name standing for one; a function module (`FUGR/FF`) and a function include (`FUGR/I`) name their function group in `parentName`, and without it are refused `objects[].parentName is required for <name> (<code>): the name of the object it belongs to; nothing was sent` (adt-clients threw before any request); one object alone also the kinds `function_group`, `ddl`, `data_element`, `behavior_definition`, `metadata_extension`. The description lists each code with the names standing for it.
- **`GetWhereUsed` `object_type` (single and `objects[]`):** the 28 where-used codes (`VIEW/DV` among them), each listed with its names, on both system types; its description no longer lists twelve kinds (among them `intf/if` and `stru/dt`, which no table holds).
- **`GetIncludesList` `object_type` and `objects[].object_type`:** `PROG/P`, `PROG/I`, `FUGR/F`, `CLAS/OC`, and the main types `FUGR` and `CLAS`; the enum's `FUGR` is now read as `FUGR/F`. The friendly names it read by hand (`PROGRAM`, `INCLUDE`, `CLASS`, `FUNCTION_GROUP`, `FUNCTIONGROUP`) are refused.
- **`GetObjectStructure`, `GetNodeStructure`, `GetObjectsByType`, `GetObjectsList` (both forms), `GetObjectInfo` (both forms), `HandlerGet` `object_adt_type` (`object_structure`, `node_structure`):** a code of the system type's table (29), a name, or a main type that names one code.
- **`SearchObject` and `HandlerSearch` `object_type`** take the search names of the system type's object types list ([see below](#changed--breaking-for-a-searchobject-or-handlersearch-caller-the-filter-takes-search-names)).
- **`GetObjectVersions`, `GetObjectVersionSource`, `GetObjectVersionDiff` `object_type`:** the kinds the tables list versions for; a refusal names them.
- **The compact tools' `object_type`** (`HandlerCreate`, `HandlerGet`, `HandlerUpdate`, `HandlerDelete`, `HandlerDeletionCheck`, `HandlerCheckRun`, `HandlerLock`, `HandlerUnlock`, `HandlerValidate`, `HandlerActivate`, `HandlerWhereUsed`) and `HandlerProfileRun` `target_type`: the members the system type's table serves; a refusal adds `Supported: …`. Members each one routed only to refuse leave its enum: `HandlerActivate` loses `CDS_UNIT_TEST`, `LOCAL_DEFINITIONS`, `LOCAL_MACROS`, `LOCAL_TEST_CLASS`, `LOCAL_TYPES`, `RUNTIME_DUMP`, `RUNTIME_PROFILE`, `TRANSPORT` and `UNIT_TEST`; `HandlerCreate` loses `CDS_UNIT_TEST`, `UNIT_TEST`, the four `LOCAL_*`, `RUNTIME_DUMP` and `RUNTIME_PROFILE`; `HandlerGet` loses `RUNTIME_DUMP` and `RUNTIME_PROFILE`; `HandlerUpdate` loses `RUNTIME_DUMP`, `RUNTIME_PROFILE` and `TRANSPORT`.
- **`RunATC` `objects[].type` is the system type's** ([see below](#changed--breaking-for-a-runatc-or-validateservicebinding-caller)).

**Migrating:** send a code the list names: the refusal names them, and so does the tool's description on the system type.

### Changed — breaking for a caller that names a type by a friendly name or a main type

- **A main type** (the part of a code before its slash, the TADIR type: `CLAS`, `DTEL`, `DSFD`, …) **stands for its code where exactly one accepted code has it**, in either case: the call goes on exactly as that code. Where two or more codes share it, it is refused naming them: `"<value>" is the main type of <codes>: name one of these codes; nothing was sent` — `TABL` (`TABL/DT`, `TABL/DS`), `PROG` (`PROG/P`, `PROG/I`), `FUGR` (`FUGR/F`, `FUGR/FF`, `FUGR/I`; on where-used `FUGR/F`, `FUGR/FF`), `MSAG` (on the structure tools), `ENHO`. The main type is the one the code's entry in the tables states (`main`, interfaces-adt 24); a group-only code (`VIEW/DV`) has none.
- **The main-type-shaped names are gone:** `clas`, `prog`, `fugr`, `tabl`, `ddls`, `dtel`, `doma`, `intf`, `ttyp`, `srvd`, `srvb`, `ddlx`, `bdef`, `dcls`, `xslt`, `ftg2`, `devc` are main types now, read by the rule above. So `TABL` / `tabl` and `PROG` / `prog` are refused as ambiguous where they used to mean `TABL/DT` and `PROG/P`, and `FUGR` where it meant `FUGR/F`; `CLAS`, `INTF`, `DEVC`, `DDLS`, `DTEL`, `DOMA`, `TTYP`, `SRVD`, `SRVB`, `DDLX`, `BDEF`, `DCLS`, `XSLT` (and `FTG2` where `FTG2/FT` is served) reach the same code as before.
- **`function` and `func` are the function module (`FUGR/FF`)**, as `functionmodule` and `function_module` are; **`functiongroup` is the function group (`FUGR/F`)**. `function` and `func` used to mean the group. On where-used a function module is named `GROUP|FM` in `object_name`.
- **The names that stay:** `class`, `program`, `include`, `function`, `functiongroup`, `interface`, `package`, `table`, `structure`, `domain`, `dataelement`, `view`, `functionmodule`, `function_module`, `func`, `stru`; and the new `dbview` (below).
- **A value's case says what it is** (2026-10-31, the owner's rule; measured on S/4HANA, where `VIEW` was answered as a DDL source): a value in lower case is a friendly name, a value in upper case a code, a main type or a search name of the system type's object types list. So **`VIEW` is the dictionary view**, the search name `VIEW` whose list item is `VIEW/DV`: `GetWhereUsed` (single and `objects[]`), `ActivateObjects`, `ActivateObjectLow` and `HandlerActivate` (`objects[].type`, `object_adt_type`) read it as `VIEW/DV`, where they read it as `view` (`DDLS/DF`); `SearchObject`, `HandlerSearch`, `DescribeByList` and `GetObjectInfo`'s enrichment send it as `VIEW`, where they sent `DDLS`; the structure tools (`GetObjectStructure`, `GetNodeStructure`, `GetObjectsByType`, `GetObjectsList`, `GetObjectInfo`, `HandlerGet` `object_structure` / `node_structure`), which take no `VIEW/DV`, refuse it naming their list, where they read it as `DDLS/DF`. `view` stays the CDS view (`DDLS/DF`), and so does `View`: a value in mixed case, and a value in upper case that is no code, main type or search name (`CLASS`, `TABLE`, `DBVIEW`), is read as the friendly name, as before. Of the friendly names, `view`, `func` and `stru` are words of the tables in upper case; `FUNC` and `STRU` are search names listing the code `func` and `stru` stand for (`FUGR/FF`, `TABL/DS`), so their reading is unchanged. With it, an upper-case search name stands for the code its list item has where the argument takes that code and no main type names it: `DTAB` (`TABL/DT`), `INCL` (`PROG/I`) and `REPO` (`PROG/P`) are newly taken by where-used, the activation tools and the structure tools, `INCL` and `REPO` by `GetIncludesList` (on cloud, where no program is activated, the activation tools take `DTAB` only). The descriptions say which values are names (lower case) and which are codes, main types and search names. **Migrating:** send `view` (or `DDLS/DF`) for a CDS view (DDL source); `VIEW`, `dbview` or `VIEW/DV` for a dictionary view.
- **Codes no release lists are refused:** `stru/ds` (`stru` is the structure), `doma/dm` and `bdef/bd` (the domain is `DOMA/DD`, the behaviour definition `BDEF/BDO`), `ttyp/st`, `intf/if`, `stru/dt`, and bare main types no table holds as a code.

**Migrating:** for a function group send `functiongroup` or `FUGR/F`, for a function module `function`, `func`, `FUGR/FF` (with its group); for a table `TABL/DT` or `table`, a structure `TABL/DS`, `structure` or `stru`, a program `PROG/P` or `program`, an include `PROG/I` or `include`.

### Changed — breaking for a `SearchObject` or `HandlerSearch` caller: the filter takes search names

- **`object_type` is a name of the declared system type's object types list** (the quick search's own filter vocabulary, interfaces-adt 24's `ADT_SEARCH_TYPES_ONPREM`, 385 names, and `ADT_SEARCH_TYPES_CLOUD`, 372): a main type (`CLAS`, `DEVC`, `TABL` — tables and structures), an alias of one subtype (`STRU` structures, `DTAB` database tables, `FUNC` function modules, `INCL` includes, `REPO` programs) or a group (`ABAP_TEST_COCKPIT`), either case; it is sent upper-cased. A name only the other system type's list holds is refused.
- **An ADT type code stands for the name the search reads it as:** the list item whose type it is (`CLAS/OC` → `CLAS`, `DEVC/K` → `DEVC`, `TABL/DS` → `STRU`, `TABL/DT` → `DTAB`, `FUGR/FF` → `FUNC`, `PROG/I` → `INCL`; `PROG/P`, the type of `PROG` and `REPO`, → `PROG`), else the main type its entry in the tables states (`ENHO/XHH` → `ENHO`, `FUGR/I` → `FUGR`, `MSAG/NN` → `MSAG`). The search selects the same objects it selected for the code (measured: a code equal to an item's type selects as that item, any other code as the text before its `/`); the request carries the name instead of the code. `DescribeByList` and `GetObjectInfo`'s enrichment search send their types through it too.
- **A name standing for a code** (the friendly names the tools take: `class`, `program`, `include`, `function`, `functiongroup`, `interface`, `package`, `table`, `structure`, `domain`, `dataelement`, `view`, `functionmodule`, `function_module`, `func`, `stru`, `dbview`), in lower case — in upper case only where it is no search name, so `VIEW` is the search name (above) —, **is read as its code**, once, and that code as above: `class` → `CLAS`, `program` → `PROG`, `include` → `INCL`, `function` / `functionmodule` / `function_module` / `func` → `FUNC`, `functiongroup` → `FUGR`, `interface` → `INTF`, `package` → `DEVC`, `table` → `DTAB` (database tables, `TABL/DT`), `structure` / `stru` → `STRU`, `domain` → `DOMA`, `dataelement` → `DTEL`, `view` → `DDLS` (a CDS view, `DDLS/DF`, as `view` means on every other tool), `dbview` → `VIEW` (the dictionary views, `VIEW/DV`). 21.x sent a friendly name as given.
- **Anything else is refused before anything is sent:** `object_type "<value>" is neither a name of this system's object types list nor an ADT type code or a name standing for one: it takes the search names (e.g. CLAS, DEVC, STRU), an ADT type code (e.g. TABL/DS) or a name standing for a code (e.g. class, structure); nothing was sent` — a code no list item and no table holds (`NOPE/XX`, which the system answered with no hits, silently), an unknown name, a name only the other system type's list holds.
- **`DescribeByList`** sends an object's type the same way; a type the search does not take is not sent, and the object is searched without one, as a type the system refused was. Its description names the search names, codes and friendly names it takes, and that an object of any other type is searched by its name alone.

**Migrating:** a search name (`CLAS`, `STRU`, `DTAB`, `FUNC`, …), an ADT type code or a friendly name is taken; friendly names are mapped to their code's search name (`table` → `DTAB`, `view` → `DDLS`); a value 21.x sent for a type the system serves is still taken. For the dictionary views send `dbview` or `VIEW/DV` (`view` and `VIEW` are a CDS view); a value the refusal names is sent as a search name, a code or a friendly name instead.

### Changed — breaking for a `RunATC`, `ValidateServiceBinding` or `HandlerServiceBindingValidate` caller

- **`RunATC` offers the object types of the declared system type.** On premise: `class`, `interface`, `function_group`, `package`, `ddl_source`, `table`, `behavior_definition`, `program`, `program_include`, `function_include`, `class_include`. On cloud the same without `program` and `program_include`: ABAP cloud holds no program or program include of the caller's (the cloud table lists neither with `create`). The `objects[].type` enum and the description of each system type list exactly its types; a type outside them is refused naming the list before any call. **Migrating:** on cloud, check the class, function group or package that holds the code.
- **`ValidateServiceBinding` and compact `HandlerServiceBindingValidate` require `package_name`** (2026-10-31): the transport check they run names the binding's package. Without it, adt-clients failed with a `TypeError`; now the call is refused `package_name is required` before anything is sent, and both schemas mark it required (`HandlerServiceBindingValidate`'s listed it as optional in 21.x). **Migrating:** pass the package of the binding.

### Changed — breaking for a caller that reads an ABAP Unit run unfinished

- **`GetUnitTestResult` (and the library's `GetUnitTest`, `GetCdsUnitTest`, `GetCdsUnitTestResult`) reads the run's status once, by long polling, and SAP's answer ends the call** (2026-10-31). ADT holds the read until the run has finished (measured on premise), so the call lasts as long as the run. `FINISHED` answers the result as before (`{ success: true, run_id, finished: true, run_result }`; `GetUnitTest` and `GetCdsUnitTest` also `run_status`); another status answers `{ success: true, run_id, status }`, SAP's status as it named it, with no result read; a status document with no `aunit:progress` status is a failure at the step `read status` whose message carries the document as SAP sent it. 21.x read the status at most 5 times and answered a run unfinished after them `{ success: true, run_id, finished: false, run_status, message }`; that answer is gone. A run tool waiting for its run (`wait`, under Added) answers an unfinished run the same way, where 21.x answered it `finished: false` with `run_status` and `message`. **Migrating:** start a long run with `wait: false` and read it by `run_id` (`GetUnitTestResult`, or `GetUnitTestStatus` for the status alone); read an unfinished run from `status` (SAP's status value) in place of `finished: false`, and read on by `run_id`.

### Changed

- **One object named by a friendly name is activated exactly as one object of its code** (`ActivateObjects`, `ActivateObjectLow`, `HandlerActivate` `objects[]` and `object_adt_type`): the name is read as its code once at the boundary, and the code is routed. `functiongroup`, `dataelement`, `view` and `stru` are now activated through their type's own activation and answer the activation verdict, as `FUGR/F`, `DTEL/DE`, `DDLS/DF` and `TABL/DS` are; they used to start an activation run and answer `{ run_id }`. A main type standing for a single-activation code (`CLAS`, `DTEL`, …) is activated the same way.
- **`preaudit` (`ActivateObjects`, `ActivateObjectLow`) names what takes single-object activation:** the codes, the kinds, the names standing for those codes, and a main type standing for one of them; their activation always sends `preauditRequested=true`, and a group activation sends `preaudit` as given.
- **The compact tools name the arguments a type needs, and refuse a call without one before anything is sent:**
  - `HandlerLock` `PACKAGE(object_name*, super_package*)` — `super_package is required for package locking.`;
  - `HandlerValidate` `BEHAVIOR_DEFINITION(object_name*, package_name*, description*, root_entity*, implementation_type*)`, `BEHAVIOR_IMPLEMENTATION(object_name*, package_name*, behavior_definition)`, `METADATA_EXTENSION(object_name*, description*, package_name*)`, `SERVICE_BINDING(object_name*=service_binding_name*, service_definition_name*, package_name*)`. The refusals name the tool's arguments and the ones missing (`… requires package_name, description, root_entity and implementation_type; missing: root_entity`), where they named `packageName`, `rootEntity`, … ; `SERVICE_BINDING` without `package_name` is refused, where adt-clients threw a `TypeError`.
  - The parameter descriptions say which types need them: `HandlerValidate` `package_name`, `description`, `root_entity`, `implementation_type`, `behavior_definition`; `HandlerLock` `super_package`.
- **The package listings read each answered type against the tables.** `TTYP/DA` gets the kind `tableType` (its real code had none); a code no table holds (`STRU/DT`, `TTYP/DF`, `TTYP/TT`, `INTF/IF`, bare `FUGR`, `BIMP/BIM`) gets no kind and no `codeFormat`. `PROG/I` keeps `program`.
- **`GetNodeStructure` on a package** handles a blank answer as a package's for `package` and `DEVC` too, which the boundary reads as `DEVC/K`.
- **`GetIncludesList`'s reads are analysed by `analyseException`**: an include that is not there is answered absent, where a failed read could be read as refused.
- **The internal searches send the search name of their code's main type, read from the tables' `main`:** the package search `objectType=DEVC`, the enhancement subtype search `ENHO` / `ENHS` — the requests 21.x sent, now typed by the tables.
- **`DescribeByList`'s description** names `FUGR/F` and `FUGR/FF` (it named `FUGR/FC`, which no release lists, and the bare `FUGR`).
- **The debugger's breakpoint `object_type`** takes the label (`CLAS`, `PROG`, `INCL`, `FUNC`) or its code (`CLAS/OC`, `PROG/P`, `PROG/I`, `FUGR/FF`), either case, as before; `FUNC` is a function module.
- **Answered types:** a type code from an ADT answer is read against the tables (adt-strategies 0.16's `type` / `unknownType`); the server's answers carry the type as ADT sent it, and a code no table holds keeps no derived kind (above).

### Changed — breaking for a caller of a `-ro` binary: a read-only set changes nothing in the system

- **The read-only binaries serve no tool that runs code or otherwise changes the system** (the owner's decision, 2026-10-31: a read-only set guarantees that nothing in the system changes; of the tools that run something, only the ATC run stays). `mcp-abap-adt-ro`, `-http-ro` and `-sse-ro` no longer serve `RuntimeRunClass` and `RuntimeRunProgram` (the code they run can change data), `RuntimeCreateProfilerTraceParameters` (it creates a profiler trace parameter set) or, on stdio, `LogoffLeftoverSession` (a logoff releases every lock the session holds); `mcp-abap-adt-compact-ro` no longer serves `HandlerLeftoverSessionLogoff`. `RunATC`, `GetATCRunStatus` and `GetATCFindings` stay. The full binaries serve every one of them as before, on every transport and system type they did; no tool's arguments or requests changed. Tool counts, stdio / Streamable HTTP / SSE: core-ro 70 / 71 / 69 (was 74 / 74 / 72), compact-ro 19 / 19 / 18 (was 20 / 19 / 18); core and compact unchanged. The `-ro` helps and the docs say so. With the run tools now in the write collection of tool retrieval, the search sentences (`_meta`) of `RuntimeRunProgram` and `ActivateProgram` were reworded so that "execute a report" and "fix a report and activate it" still find each in that collection's top five. **Migrating:** to run a class or a program, schedule a profiler trace or log a leftover session off, use a full binary (`mcp-abap-adt`, `-http`, `-sse`; `mcp-abap-adt-compact` for `HandlerLeftoverSessionLogoff`).
- **`[read-only]` marks only what changes nothing in the system.** Dropped from the tools above and from every other tool that changes the system without changing a repository object (none is served by a read-only binary): compact `HandlerProfileRun` and `HandlerProfileSchedule`; the debugger tools that open, change or end a debug session or move a debuggee — `DebugStartListener`, `DebugTakeOverListener`, `DebugStep`, `DebugStepToLine`, `DebugTerminate`, `DebugStop`, `DebugSetBreakpoints`, `DebugDeleteBreakpoint`, `DebugCreateWatchpoint`, `DebugDeleteWatchpoint`, `DebugSetVariable`, `DebugSetSettings`, `DebugSetStackPosition`, `DebugCreateMemorySnapshot`, `DebugBatchEnd`, `AmdpDebugStart`, `AmdpDebugStop`, `AmdpDebugStep`, `AmdpDebugCancel`, `AmdpDebugSetBreakpoints`, and compact `HandlerDebugBreakpoints`, `HandlerDebugSession`, `HandlerDebugStep`, `HandlerDebugMaintain`, `HandlerDebugBatch`. The debugger's reads (`DebugGetStack`, `DebugGetVariables`, `DebugListBreakpoints`, `DebugWait`, the memory snapshot reads, …), `DebugBatchBegin`, the batch tools, the background-run reads and the leftover-session list keep it. Only the descriptions' leading marker changed.

### Changed — breaking for an embedder that composes the handler groups of `@mcp-abap-adt/lib/handlers`

- **`RunATC`, `GetATCRunStatus` and `GetATCFindings` moved from `HighLevelHandlersGroup` to `SystemHandlersGroup`** (beside the run tools), which is how the read-only binaries serve them. A composition with `HighLevelHandlersGroup` and without `SystemHandlersGroup` — `HandlerExporter` with `includeSystem: false`, or the groups listed by hand — no longer has the ATC tools; one with `SystemHandlersGroup` and without the high group — `includeHighLevel: false` — now has them. **Migrating:** to keep the ATC tools, include `SystemHandlersGroup` (`includeSystem: true`, the default); to leave them out where the system group is wanted, filter the three names out of its entries.
- **`RuntimeRunClass`, `RuntimeRunProgram` and `RuntimeCreateProfilerTraceParameters` left `SystemHandlersGroup` for the new `RuntimeRunHandlersGroup`** (`@mcp-abap-adt/lib/handlers`); `SystemHandlersGroup` takes no options (`SystemHandlersOptions`, its `background` switch, and `withoutBackgroundParameter` are gone: no set serves a run tool without `background`). `HandlerExporter` (`includeSystem`) and `EmbeddableMcpServer` (`system`) add the new group beside the system group, so their tool lists are unchanged. `expositionGroups` / `registryForExposition` serve the run tools and their background-run tools with `high`, no longer with `readonly`, and the leftover-session logoff with `high` only (every exposition keeps the list). The new `LeftoverSessionListHandlersGroup` and compact `CompactLeftoverSessionListHandlersGroup` serve the list alone, as the read-only sets do. **Migrating:** a composition listing the groups by hand adds `RuntimeRunHandlersGroup` to keep the run tools; one built from `['readonly']` adds `high` for them and for the logoff; drop the second argument of `new SystemHandlersGroup(context, …)`.

### Changed — breaking for code that imports `@mcp-abap-adt/lib`

- **The server's ADT client is typed per system type** (`IServerAdtClient<V>`, `src/lib/adtClientContract.ts`, composed from interfaces-adt's tables): `createAdtClient()` / `getAdtClient()` answer it, `createOnPremAdtClient()` the on-premise one, `createOnPremExecutor()` `AdtExecutor<'onprem'>`; a member a system type's table does not serve does not compile on that type. Its `getUtils()` is interfaces-adt's typed atoms of the system type (adt-clients 39): `search` takes `IAdtSearchObjectsParamsOf<V>` (`IServerObjectSearch`), where-used `IAdtTypedWhereUsed`, the group members `IAdtTypedGroupLifecycle` — a search filter is a search name, a group reference to `FUGR/FF` or `FUGR/I` names its `parentName`, `VIEW/DV` is taken. **Migrating:** call the client through these types; for a member on premise only, take `createOnPremAdtClient()`; pass a search name to `search`, and a function module's group in `parentName`.
- **`ActivationPlan`'s group is typed by the system type it is sent on** (`GroupActivation`: `{ variant: 'onprem' | 'cloud', references }`, `@mcp-abap-adt/lib/handlers/write`), where it was an `IObjectReference[]`; `activationPlan(objects, variant)` builds one from a tool's `objects[]` (`ActivationObject`). **Migrating:** build the plan with `activationPlan` rather than by hand.
- **Removed exports:** `TYPE_TO_FAMILY` (`@mcp-abap-adt/lib/handlers/write`), `toLowObjectType`, `toLockObjectType` and `LowObjectType` (`compact-shared`). **Migrating:** route by `SINGLE_ACTIVATION_ROUTES`, `COMPACT_ACTIVATE_ROUTES` and the `COMPACT_*_KINDS` maps.
- **Dependencies:** `@mcp-abap-adt/interfaces-adt` `^24.0.1` (was `^20.1.0`; `lib` and `compact-modify`), `@mcp-abap-adt/adt-clients` `^39.0.0` (was `^37.2.0`), `@mcp-abap-adt/adt-strategies` `^0.17.0` (was `^0.15.0`), from the registry.

### Added

- **`HandlerActivate` activates a `FUNCTION_MODULE`** (named `GROUP|MODULE` in `object_name`, or with the new `function_group_name`; without the group, or with two groups, the call is refused before anything is sent) **and a `BEHAVIOR_IMPLEMENTATION`** (activated as its class). Both are recorded in batch mode, each one request: a behaviour implementation its class's activation, a function module one activation run under its group (`tools/batch-handlers.json`, [Batch Mode](docs/user-guide/BATCH_MODE.md)).
- **`VIEW/DV` (a dictionary view) is a where-used and a group-activation code** (`GetWhereUsed` `object_type`, `ActivateObjects` / `ActivateObjectLow` / `HandlerActivate` `objects[].type`, on premise and on cloud): adt-clients 39 addresses it under `/sap/bc/adt/ddic/views`. Each description lists it. **`dbview`** is a new friendly name for it, either case, wherever a name is taken for a code that argument serves (there, and the search's `VIEW`); `view` stays the CDS view (`DDLS/DF`). The structure tools (`GetObjectStructure`, `GetNodeStructure`, …) take no `VIEW/DV`, so they refuse `dbview` naming their list.
- **On cloud, the program reads:** `GetProgram` (core and core-ro), `CheckProgram`, `GetProgramVersions`, `GetProgramVersionSource`, `GetProgramVersionDiff` and `RunProgramUnitTest` are served on cloud too, and compact `HandlerGet` `PROGRAM` works there; their descriptions say that on cloud the programs are SAP's. `CheckProgramLow` no longer refuses a cloud connection. The program writes stay on premise.
- **`RunATC` checks programs, program includes, function includes and class includes.** `objects[].type` also takes `program` and `program_include` (on premise), `function_include` (with the new `function_group`, the include's function group) and `class_include` (with the new `include_kind`: `definitions`, `implementations`, `macros` or `testclasses`; `name` is the class). An include is checked as the object that owns it. A function include without `function_group`, a class include without `include_kind`, and either field on a type that does not read it are refused before any call, naming the field and the type. The answer's `objects` names `function_group` / `include_kind` beside the name and type.
- **`GetATCFindings` with `detail: 'full'` answers more of each finding.** Beside the terse fields: `column` (from the location's `start=LINE,COLUMN`; the fragment's parts are `;`-separated, and a line is read from `#type=…;name=…;start=29` too), `check_id`, `check_class`, `message_id`, `documentation_uri` (the finding's link to its ATC documentation), `exemption_approval` and `exemption_kind` as the worklist gives them, and `quickfixes` (the `manual`, `automatic`, `pseudo`, `ai_based` and `ai_enabled` flags of the finding's quick fixes). `full` used to answer the same as `terse`; `terse` is unchanged. Exempted findings are still not in the worklist: adt-clients reads it with `includeExemptedFindings=false`.
- **`RunAbapUnit` runs ABAP Unit by a run target** (high group, beside `RunUnitTest` and the other per-object run tools: the full binaries `mcp-abap-adt`, `mcp-abap-adt-http` and `mcp-abap-adt-sse`, on premise and cloud; no `-ro` binary serves it, since the tests a run executes can change data in the system). `target` names an object, `{ kind: 'object', name, type }`, `type` one of the 28 ABAP Unit run object types (the keys of interfaces-adt 24's `ABAP_UNIT_RUN_TYPES`: `CLAS/OC`, `CLAS/OCL`, `PROG/P`, `FUGR/F`, `FUNC`, `DDLS/DF`, …), or a package, `{ kind: 'package', name, include_subpackages }` (`include_subpackages` required there). It runs through adt-clients 39's generic runner (`getAbapUnitTestRunner`): an object goes as an `osl:flatObjectSet` with one `osl:object`, a package as an `osl:packageSet` with one `osl:package`; with `wait` (below) its status is read by long polling until SAP answers it finished and the run answered as `RunUnitTest`'s, or its `run_id` is answered right after the start. `scope`, `risk_level` and `duration` take the names compact `HandlerUnitTestRun` takes; left out, the library's defaults are sent (own tests, assigned tests as a preview; every risk level and duration). A CDS view's tests are assigned tests: they execute with `scope.foreign_tests: true`, and with the default scope the result lists them as a preview, unexecuted, with no alert. The endpoint answers a type it does not run with an empty result, so a type outside the registry, an object without `type`, a package without `include_subpackages`, a field of the other kind or a flag that is not a boolean is refused before anything is sent. The per-object run tools are unchanged. `legacy` is left out (`available_in`: SAP_BASIS 7.40 has no `/abapunit/runs`). Compact `HandlerUnitTestRun` takes the same `target` (below).
- **Compact `HandlerUnitTestRun` runs by a run target too** (2026-10-31): beside `tests` (chosen test classes of global classes, unchanged, with either runner), it takes `target`, `RunAbapUnit`'s own schema piece and mapping — all tests of one object of any of the 28 run object types (a report `PROG/P`, a function group `FUGR/F`, a CDS view `DDLS/DF` with `scope.foreign_tests: true`, …) or of a package, `{ kind: 'package', name, include_subpackages }`. Exactly one of `tests` and `target` per call; both or neither is refused naming the two, before anything is sent, and so is a target `RunAbapUnit` refuses. A target run is started through adt-clients 39's generic runner (`getAbapUnitTestRunner().run`) and answered `{ success, run_id }`, its status and result read by run_id with `HandlerUnitTestStatus` and `HandlerUnitTestResult`; `title`, `context`, `scope`, `risk_level` and `duration` are sent with it. The generic runner starts a target asynchronously only (its `runSync` takes ADT URIs), so `target` with `runner: 'sync'` is refused before anything is sent. `tests` is no longer required by the schema.
- **`wait`: whether a tool that starts an ABAP Unit run waits for it** (2026-10-31). `RunUnitTest`, `RunCdsUnitTest`, `RunProgramUnitTest`, `RunFunctionGroupUnitTest`, `RunFunctionModuleUnitTest` and `RunAbapUnit` take `wait`, a boolean, default `true`. `true`: the run is started and its status read once by long polling — the call lasts as long as the run (measured on premise: ADT holds one status long poll until the run has finished, 97 s for a 90 s test, 207 s for a 200 s one, and returns on no progress step). SAP's answer ends the call: `FINISHED` answers the result (`{ success: true, run_id, finished: true, run_result }`, as before); another status answers `{ success: true, run_id, status }`, SAP's status as it named it, and the result is not read — the run is read on by `run_id`; a status document with no `aunit:progress` status is a failure at the step `read status` whose message carries the document as SAP sent it. One status read per call, nothing repeated. `false`: the call answers `{ success: true, run_id }` right after the start, and the status and result are read by `run_id` (`GetUnitTestResult`, `GetUnitTestStatus`). A long run under a client with a request time limit is started with `wait: false`: with the MCP TypeScript SDK's default 60 s limit, a 200 s waiting call was cut by the client and its `run_id` lost (measured). A `wait` that is not a boolean is refused before anything is sent, and so is a `wait` with `runner: 'sync'` (one request answered with the finished result). The readers read the status the same way ([see above](#changed--breaking-for-a-caller-that-reads-an-abap-unit-run-unfinished)).
- **Public surface** (`@mcp-abap-adt/lib/compact-shared`, unless named otherwise): the projections module (`adtProjections`: `projected`, `ACTIVATION_CODES`, `ACTIVATION_NAMES`, `SINGLE_ACTIVATION`, `SINGLE_ACTIVATION_NAMES`, `SINGLE_ACTIVATION_ROUTES`, `WHERE_USED_CODES`, `WHERE_USED_NAMES`, `INCLUDES_PARENTS`, `INCLUDES_PARENT_MAIN_TYPES`, `VERSIONED_KINDS`, `TABLE_CODES`, `TYPE_NAMES`, `TYPE_NAME_LIST`, `TYPE_NAME_VALUES`, `ATC_OBJECT_TYPES`, `ATC_OBJECT_CODES`, the `COMPACT_*` lists, routes and `*_KINDS`, the `*_KIND_ROUTES`, `AtcKindOn`, `AdtCodes`, `TableMainOf`, `MainTypeCodes`, `KindsOf`, `VersionedKind`, `CheckKind`, `LockKind`, `UnlockKind`, `ValidateKind`), the boundary (`acceptedOf`, `acceptedCodeOf`, `mainTypeCodeOf`, `sharedMainType`, `notAccepted`), `ToolDefinition.variants` and `byVariant`, `variantOf` (`@mcp-abap-adt/lib/handlers`), `checkObject` and `validateObject` (read barrel), `activatePlanOnce`, `activationPlan`, `ActivationPlan`, `ActivationObject`, `GroupActivation`, `lockObject`, `unlockObject` and `chainCreateRefusal` (write barrel), and the debugger's `BREAKPOINT_OBJECT_CODES`, `BreakpointLabel`, `breakpointLabelOf`, `RUN_KIND_ROUTES`, `RunKind`, `RUN_KINDS`.

### Fixed

- **`ActivateObjects` activates a structure named `TABL/DS` and a domain named `DOMA/DD` through their own activation.** The map from type code to family named `ttyp/st` (a code ADT never sends) for the structure, so a `TABL/DS` went to group activation and a call naming `TTYP/ST` activated a structure of that name; `DOMA/DD`, the domain's code, was not in the map. A table type (`TTYP/DA`, or `TTYP`) goes to group activation.
- **`ActivateObjects`' `preaudit` says what is sent, and for which types** (see Changed). It said the single-object path had "no preaudit parameter at all", and `ActivateObjects` said only "Default: true".
- **The read-only binaries serve `RunATC`, `GetATCRunStatus` and `GetATCFindings`.** Each says "[read-only]", and none of `mcp-abap-adt-ro`, `-http-ro`, `-sse-ro` served them. No compact binary has an ATC route. `CreateClass` gained the search keyword "class on a transport", which keeps it in the write collection's top five for "create a class and add it to a transport" with the ATC tools gone from that collection.
- **The ABAP Unit run tools no longer say `[read-only]`.** `RunUnitTest`, `RunCdsUnitTest`, `RunProgramUnitTest`, `RunFunctionGroupUnitTest`, `RunFunctionModuleUnitTest` and compact `HandlerUnitTestRun` started their descriptions with `[read-only]`, though the tests a run executes can change data in the system and no read-only binary serves them. The marker is dropped; nothing else of their contracts changed. The tools that read a run's status or result (`GetUnitTest`, `GetUnitTestStatus`, `GetUnitTestResult`, `GetCdsUnitTest`, `GetCdsUnitTestStatus`, `GetCdsUnitTestResult`, compact `HandlerUnitTestStatus`, `HandlerUnitTestResult`, `HandlerCdsUnitTestStatus`, `HandlerCdsUnitTestResult`) keep it.
- **`HandlerValidate` `SERVICE_BINDING` and `ValidateServiceBinding` without `package_name`** are refused naming it, where adt-clients failed with a `TypeError`.
- **`HandlerServiceBindingValidate`'s description names `package_name`, the binding's package, as required** (2026-10-31): the check it runs names the binding's package, and a call without it is refused `package_name is required` before anything is sent; the description listed it as optional. Its parameter description says it is the binding's package. Its schema marks it required (see the breaking change above).
- **Every activation code a tool offers can be sent through its schema** (2026-10-31, measured on S/4HANA): `ActivateObjects`' `objects[]` declared only `name` and `type`, so the `parentName` a function module (`FUGR/FF`, and `function`, `functionmodule`, `function_module`, `func`) or a function include (`FUGR/I`) needs was dropped by the schema and every such call was refused `objects[].parentName is required for …`; it declares `parentName` now. Compact `HandlerActivate`'s single form with `object_adt_type` takes `parentName` beside it (it named no parent, so `FUGR/I` there was refused the same way). The `parentName` of `ActivateObjects`, `ActivateObjectLow` and `HandlerActivate` (single and list form) says it is required for those codes and names: the function group the object belongs to.
- **A group activation SAP cancelled is no longer answered as activated** (2026-10-31, measured on S/4HANA: `ActivateObjects` of a `VIEW/DV` answered `activated: true` over SAP's W "Activation was cancelled." and `activationExecuted="false"`; present in 21.0.0). `ActivateObjects` and `ActivateObjectLow`'s group path read SAP's own verdict: the run's results' `activationExecuted` and the messages' severity. A run whose results say `activationExecuted="false"` answers `activated: false` with its messages, its `message` naming it, and `nothing_to_activate: true` where no message explains it (as the single-object answer says it); results that state no `activationExecuted` are judged by their messages' severity, as before. Compact `HandlerGet` `part: activation_results` answers `activated` beside the messages: SAP's verdict as the results state it, `null` where they state none.
- **`ValidateServiceBinding`, `HandlerValidate` `SERVICE_BINDING` and `HandlerServiceBindingValidate` answer the transport check's verdict** (2026-10-31, measured on ABAP Cloud and S/4HANA: `admissible: false` with an empty message for every name, a free one included; present in 21.0.0). The check they run (`POST /sap/bc/adt/cts/transportchecks`) states its verdict in `RESULT`, which was not read: `S` answers `admissible: true`, `E` `admissible: false`, each with SAP's messages beside it (`messages: [{ type, text }]`, from each `CTS_MESSAGE`'s `SEVERITY` and `TEXT`); any other value is answered as `result`, exactly as SAP sent it, with its messages and no `admissible`. Their descriptions say so, and that creating the binding checks the name, the package and the service definition itself: SAP answered `S` for an existing binding's name and for a package that does not exist (measured). The type validations (`ValidateObjectLow`, `HandlerValidate` for the other types) are unchanged.

### Repository (nothing in the published packages)

- **`npm audit --audit-level=moderate` passes again.** The lockfile takes `follow-redirects` 1.16.2 (GHSA-mrwp-f3q8-3g9p, through axios) and `babel-plugin-istanbul` 8.0.2 (`npm audit fix`); the root `package.json` overrides `minimatch` with `^11.0.3` (GHSA-g3hv-75wg-m249) and `glob` with `^14.0.3` (GHSA-3g3m-2fjr-6pw4), every copy of which is in jest's tree, the lockfile regenerated by npm. `deepmerge` (low, GHSA-gcqx-w48m-w2h4, inside jest-config) has no fixed release yet.
- **The debugger suite and `CheckPackage`'s case take the shared package on cloud too** (2026-10-31, measured on ABAP Cloud: the template's debugger probe package `$TMP` was refused `403 ExceptionResourceNoAccess`, so every debugger case failed, and `CheckPackage` checked `ZMCP_SHARED`, which a system whose shared package has another name does not hold). The template names neither package any more: the debugger probe goes into `debugger_handlers`' `package` when one is given, else into `shared_dependencies.package` — the package `npm run shared:setup` creates on premise and on cloud, recording no changes as the template configures it, so the probe needs no transport ($TMP is refused on cloud, and `ZLOCAL` is a structure package there) — and `check_package_high` checks its `package_name` when one is given, else `shared_dependencies.package`.
- **`SearchSource`'s case scans the shared package by default** (2026-10-31). The template no longer sets `search_source_readonly.scan_package` to a fixed name that had to equal `shared_dependencies.package`: `SearchSourceHandler.test.ts` scans the case's `scan_package` when one is given, else `shared_dependencies.package` — the package `npm run shared:setup` creates and seeds with the objects the queries look for — as the debugger probe and `CheckPackage`'s case do. The test's own fallback to a package of one system's name is gone.
- **The test-config template's cases skip a legacy system while legacy support is parked.** The template lists `legacy` in no case's `available_in` (`run_atc`'s case names `onprem` and `cloud`); a case skipped for its system runs no cleanup, so it sends no delete for an object it never created; the debugger suite writes its probe only on a system its case names; the batched-reads timing skips a legacy configuration. Measured against SAP_BASIS 7.40 SP04: 32 failing tests before, none after.

## [21.0.0] - 2026-10-30

A major for two breaking changes: `getConfig()` is gone and a stdio destination states its connection type ([#320](https://github.com/fr0ster/mcp-abap-adt/issues/320)), and `GetTypeInfo` answers every DDIC type a name is ([#321](https://github.com/fr0ster/mcp-abap-adt/issues/321)). Each has its migration note below. 21.0.0 also brings 20.1.1 to npm: 20.1.1 is tagged (`v20.1.1`) but not published, so a consumer on 20.1.0 gets its changes (stdio has no idle bound; the body-parser and fast-uri lockfile versions) with 21.0.0; its entry below says what they are. The eighteen packages are all at 21.0.0, every sibling range at `^21.0.0`.

### Removed — breaking for code that imports `@mcp-abap-adt/lib/utils`

- **`getConfig()` is gone from `@mcp-abap-adt/lib/utils`**, and so are its private twin in `src/lib/config.ts`, `parseAuthType` and the certificate/Kerberos field reader ([#320](https://github.com/fr0ster/mcp-abap-adt/issues/320)). `getConfig()` built a `SapConfig` from `process.env` by guessing: an absent or unknown `SAP_AUTH_TYPE` became `basic`, `snc` became `basic` too, and an absent `SAP_CONNECTION_TYPE` became `http`. No binary called it: the stdio launcher reads the `.env` itself and refuses a missing or unknown authentication, and the HTTP and SSE servers read only the request's headers. **Migrating:** build the `SapConfig` yourself from what you know, and state every field; or hand the server a connection (`setAbapConnectionOverride`) or a config (`setSapConfigOverride`, still exported).
- **stdio: a destination states its connection type.** With no `--connection-type`, `SAP_CONNECTION_TYPE` (the environment or the destination's `.env`) or `connection-type` (YAML), the start is refused, naming the three places, as for the system type. It used to mean HTTP. **Migrating:** add `SAP_CONNECTION_TYPE=http` (or `rfc`) to the destination's `.env`, or pass `--connection-type`; a `--mcp` destination read from a service key, which carries no connection type, needs `--connection-type`, the environment or YAML.
- **stdio: `--mcp=<name>` reads the connection type and the system type from the destination's own `.env`** (`<auth-broker-path>/sessions/<name>.env`), as `--env` does, below the CLI and the process environment and above YAML. They used to be read only from an `--env` file, so an RFC destination named with `--mcp` ran over HTTP unless `--connection-type=rfc` was passed.
- The integration tests' `getSapConfigFromEnv` guesses nothing either. `SAP_AUTH_TYPE` must be `basic` or `jwt`; `basic` needs `SAP_USERNAME` and `SAP_PASSWORD`, and `jwt` needs `SAP_JWT_TOKEN`. `SAP_CONNECTION_TYPE` must be stated, `http` or `rfc`. Anything else is refused, naming what is wrong.

### Changed

- **A portable archive may be shared inside the organization that licensed the SAP NW RFC SDK**, as its SAP administrators share the SDK itself; it is still never published. [Portable Build](docs/installation/PORTABLE.md), [Installation](docs/installation/INSTALLATION.md) and the archive's README say so, and the README tells a colleague how to start it: on Windows SmartScreen may ask once for the unsigned executable (More info → Run anyway, or the organization's IT allows it where policy removes that); on macOS an archive received through a browser or a messenger needs its quarantine flag cleared (`xattr -dr com.apple.quarantine <folder>`).

- **Four tools no longer build ADT URLs of their own; they call adt-clients' members** ([#235](https://github.com/fr0ster/mcp-abap-adt/issues/235)). What each answers is unchanged, checked against E19 beside the previous build:
  - `GetTransport` reads the request through `getRequest().readObjects()`. The `includeObjects`/`includeTasks` query parameters are gone: the request's document carries its objects and tasks either way (measured on E19 with all four combinations), and `include_objects`/`include_tasks` still choose what the answer carries.
  - `GetTypeInfo` tries a data element, a table type, a domain's object properties and a structure, through their members. The first lookup it used to send, a domain's `/source/main`, answered `404` for every domain and is gone; a domain is found through its object properties, as before.
  - `GetServiceBindingPreviewUrl` reads the service URLs through `getServiceBinding().getServiceGroup()`, which sends adt-clients' `Accept` for the protocol.
  - `GetEnhancementImpl` and `GetEnhancementSpot` look an enhancement's subtype up through `getUtils().search()`.

### Changed — breaking for a consumer of `GetTypeInfo`'s answer

- **`GetTypeInfo` answers every DDIC type a name is, not the first one found** ([#321](https://github.com/fr0ster/mcp-abap-adt/issues/321)). One name can be several types; MANDT, for example, is a data element and a domain. The name is read as a data element, a domain, a structure (unless `include_structure_fallback` is `false`) and a table type, and the answer is `{ name, types: [...] }`, with `types` in alphabetical order of `objectType` (`data_element`, `domain`, `structure`, `table_type`). Each entry is read from its own document:
  - a data element: its type, length, decimals, domain and labels;
  - a domain, now read in full (`doma:domain`): its type, length, decimals, output format, value table and fixed values. A fixed value's `low` and `high` are kept as written: blank is `""` (XFELD's `Nein`), and spaces are kept;
  - a structure: its name, description and package. It used to be read from a root element it does not have, so it answered empty fields.
  - a table type: its row type, access type and primary key, where it used to be answered raw.

  A successful answer that is not the type's document ends the call naming the read, instead of being read as the type absent. The object-properties lookup is gone. It answered a domain by name and text only, and its `422` for a non-domain such as SYST ended the call before the structure was read. Measured on E19 (2026-10-24): each read answers `404` for a type the name is not. **Migrating:** read `types[]` instead of the single object, and pick the `objectType` you need.

### Repository (nothing in the published packages)

- **`MCP_TEST_CONFIG` set but blank, or naming a file that is not there, is refused by every reader.** A blank value used to mean the default `tests/test-config.yaml`, and Jest's global setup answered a named file it could not read with "no config" — no auth session — while the tests refused the same name. `testConfigPathFromEnv` now refuses both, so the global setup, the tests and `shared:check` fail alike, naming the variable.
- **Every TypeScript file under `scripts/` is type-checked**: `tsconfig.test.json` includes `scripts/**/*.ts`, so `test:check` and CI refuse a script that no longer compiles ([#234](https://github.com/fr0ster/mcp-abap-adt/issues/234)). The 18 scripts that did not compile, or were one-off measurements whose results are recorded, are gone: the `probe-*` scripts, `debug-profiling`, `get-dump`, `list-dumps`, `list-traces`, `read-fm`, `classify-mcperror-throws`, `tool-provenance` and `capture-adt-corpus` (69 type errors between them, 48 in the last). The ADT corpus stays as recorded, and its README says where the capture script is in history. `tools/` holds no TypeScript.

## [20.1.1] - 2026-10-30

stdio has no idle bound: the stdio server's life and its held state are the client's.

### Fixed

- **stdio: held state no longer ends after an idle bound; the stdio server's life is the client's.** The stdio server (`mcp-abap-adt` and its compact and `-ro` variants) ended held state — a debug session, an open batch, its connections — after 30 minutes without a tool call, and logged off its SAP connections. On stdio nothing now expires on the server's clock: held state ends by its stop tool, the client closing stdin (the server then shuts down and logs off), the backend's answer, or the process's shutdown. `StdioServer` states `NO_IDLE_BOUND` and its `InstanceState` never arms a timer. Streamable HTTP and SSE keep their idle bound unchanged (`--state-idle-minutes`, default and minimum 30).

### Removed — from the stdio binaries only

- **`--state-idle-minutes` and the YAML key `state-idle-minutes` are gone from `mcp-abap-adt`** (and `-ro`, `-compact`, `-compact-ro`): the row left core's parameter table and its help, and either one stated to stdio stops the start as a removed parameter, naming the form used (`--state-idle-minutes was removed from \`mcp-abap-adt\` in 20.1.1: stdio has no idle bound — …`), so a configuration that states a bound is never silently ignored. Remove it from a stdio configuration; the HTTP and SSE binaries keep it. `MCP_STATE_IDLE_MINUTES` is the HTTP and SSE binaries' variable and is not read by stdio: an inherited one changes nothing, and stdio starts with no bound.
- **`@mcp-abap-adt/server-runtime` types:** `StdioServerOptions.stateIdleMinutes` and `CoreConfig.stateIdleMinutes` are removed (`CoreConfig` extends `Omit<IServerConfig, 'stateIdleMinutes'>`); a TypeScript caller that passed or read them no longer compiles and drops them.

### Added

- **`NO_IDLE_BOUND` and `StateIdleBound`** (`@mcp-abap-adt/lib/state`): an instance's idle bound is whole minutes or `NO_IDLE_BOUND`, "no bound", stated by type. `InstanceState`'s `idleMinutes` option and `BaseMcpServer`'s `stateIdleMinutes` take it; absent is still the default 30, so an embedder that passes nothing (`EmbeddableMcpServer`) keeps its bound.

### Changed

- **Sibling ranges at `^20.1.1`** in every manifest — `dependencies`, `peerDependencies` and `devDependencies`: server-runtime's stdio server reads lib's `NO_IDLE_BOUND`, and every binary takes the server-runtime that states it.

### Security

- **The lockfile takes body-parser 2.4.0 (under express) and fast-uri 3.1.9 (under the MCP SDK's ajv)**, for GHSA advisories published against 2.3.0 (a denial of service through trailing bytes after a compressed body) and 3.1.8 (URI scheme, path and host confusion). No dependency range changed.

## [20.1.0] - 2026-10-23

Both ABAP Unit runners, chosen per call with `runner: 'async' | 'sync'` ([#286](https://github.com/fr0ster/mcp-abap-adt/issues/286), [#313](https://github.com/fr0ster/mcp-abap-adt/pull/313)); a write whose cleanup UNLOCK fails says the object may be left locked, and a save refused by `CTS_WBO_API` 019 / 020 names the request that holds the object ([#314](https://github.com/fr0ster/mcp-abap-adt/issues/314), [#316](https://github.com/fr0ster/mcp-abap-adt/pull/316)); on `@mcp-abap-adt/connection` 19.1.0, which resends a request lost on a dead kept-alive socket once on a new connection (#314's `socket hang up`); the 7-day release age dropped ([#315](https://github.com/fr0ster/mcp-abap-adt/pull/315)). The eighteen packages are all at 20.1.0, every sibling range at `^20.1.0` — `@mcp-abap-adt/compact-modify` needs `@mcp-abap-adt/lib` 20.1.0 for `runner` on `HandlerUnitTestRun`.

### Added

- **Both ABAP Unit runners, chosen per call: `runner: 'async' | 'sync'`, default `'async'`** ([#286](https://github.com/fr0ster/mcp-abap-adt/issues/286)) — a system may serve only one of the two endpoints (an on-premise system was reported with `/sap/bc/adt/abapunit/testruns` alone, without `/abapunit/runs`). On `RunUnitTest` (class), `RunProgramUnitTest` (report), `RunFunctionGroupUnitTest` and `RunFunctionModuleUnitTest` in the full sets, and on compact `HandlerUnitTestRun`. `async` is what each did before: the full-set tools start the run, wait for it within a bound and answer the result or the `run_id` of a run that outlasts the bound (read on with `GetUnitTestStatus` / `GetUnitTestResult`); `HandlerUnitTestRun` answers `{ success, run_id }` (read on with `HandlerUnitTestStatus` / `HandlerUnitTestResult`). `sync` is one `POST /sap/bc/adt/abapunit/testruns`, answered `{ success, runner: 'sync', finished: true, run_result }` with the finished result; a failing test is an alert in it, not an error. Another value is refused before any request. Recordable in batch mode with `runner: 'sync'` (one request each). `RunCdsUnitTest` is unchanged: there is no synchronous runner for a CDS unit test.
  - **A function module's synchronous run addresses the module under its group**, so `RunFunctionModuleUnitTest` takes `function_group_name`, optional, required with `runner: 'sync'` (refused before any request without it). The run covers every test of the module's function group — nothing filters it to the module's own tests (measured by adt-clients on premise, BASIS 816, 2026-10-23; the asynchronous run answered the same there).
  - **The four full-set start tools take `scope`** (`own_tests`, `foreign_tests`, `add_foreign_tests_as_preview`; the shape compact `HandlerUnitTestRun` takes), optional, sent to either runner; without it adt-clients' defaults apply (own tests run, foreign tests listed as a preview). Foreign tests are test classes linked to the object by an ABAP Doc `"! @testing` relation. Measured on premise (BASIS 816, 2026-10-23) with a function group whose test class carries `"! @testing FUNC:<module>`, the module's run: `runner: 'sync'` with the defaults answered both test methods as a preview (`isForeign="true"`, unexecuted), and with `scope: { foreign_tests: true }` executed them (one passed, one failed); `runner: 'async'` executed them with the defaults and with `foreign_tests: true` alike. The `scope` description says so.
  - **`HandlerUnitTestRun` with `runner: 'sync'` runs every test class of each `container_class` named**: the endpoint addresses whole classes, so a `test_class` does not narrow it; `title` and `context` are not sent. It runs class tests only, as before.
  - Measured through the stdio binaries from this branch's packed packages (2026-10-23), each object with one passing and one failing test: on premise (BASIS 816) the class, a report, a function group and its module, and on an SAP BTP ABAP trial the class, a function group and its module (no reports on ABAP Cloud). Both runners answered the same two methods, one passed and one failed, for every tool; `sync` took 150–340 ms against `async`'s 530–640 ms on premise, and 0.73–0.98 s against 1.97–2.37 s on the trial.

### Changed

- **The generated tool pages show a parameter written as a reference with its type and default** (`tools/generate-tools-docs.js`): `part`, `timeout`, `runner` and the like were listed as `any`; the type and default now come from the build, as the description already did.
- **Dependency: `@mcp-abap-adt/adt-clients` `^37.2.0`** (`@mcp-abap-adt/lib`): `runSync` on the class, report, function group and function module test runners.
- **Dependency: `@mcp-abap-adt/connection` `^19.1.0`** (`@mcp-abap-adt/lib`, `server-runtime`; was `^19.0.0`): a request lost on a dead kept-alive socket — one taken from the pool whose socket ended with no byte of an answer read (`ECONNRESET`, `EPIPE`) — is sent once more on a new connection with the same cookies, session headers, CSRF token and body, so the cleanup UNLOCK of [#314](https://github.com/fr0ster/mcp-abap-adt/issues/314), which failed with `socket hang up` and left the enqueue lock with the session, now reaches SAP; `https:` keeps its sockets alive too (an idle pooled socket closed after 5 s); the logoff goes out on a connection of its own. Never resent: a request that read any byte of an answer, one on a socket opened for it, the logoff, the resend itself. The tree still holds one `@mcp-abap-adt/sap-rfc-lite`, 0.3.2.
- **Sibling ranges at `^20.1.0`** in every manifest — `dependencies`, `peerDependencies` and `devDependencies`; `@mcp-abap-adt/compact-modify`'s peer `@mcp-abap-adt/lib` included: `HandlerUnitTestRun`'s `runner` is read by lib 20.1.0, and against lib 20.0.0 it would be ignored.
- **The 7-day release age is dropped.** `.npmrc` no longer sets `min-release-age=7` or `min-release-age-exclude[]=@mcp-abap-adt/*`. The age gate conflicted with the gating `npm audit`: a security fix younger than the gate could not be installed while the audit blocked CI (seen 2026-10-22 with markdown-it 14.3.3). The defences that stay: `allowScripts` with `strict-allow-scripts=true` (no dependency install script runs), lockfile hashes, `npm ci --ignore-scripts` in CI and the images, and the gating `npm audit`. Dependabot's own cooldown is unchanged. The 20.0.0 entry below describes the rule as it was then.

### Fixed

- `docs/architecture/REQUEST_HEADERS.md` names the versions this release depends on (it still named adt-clients `^36.0.2` and lib 19.0.0).
- **A write whose cleanup UNLOCK fails says the object may be left locked** ([#314](https://github.com/fr0ster/mcp-abap-adt/issues/314)). When the UNLOCK after a write is refused by SAP or throws in the client (`socket hang up`), `cleanup` keeps its fields (`message`, `origin` or `error: "client_threw"`, `request`, `failures`) and adds `left_locked: true`, `lock_handle`, the locked `object` (`{ type, name }`; a class include names its class) and `warning`: "the object may be left locked: the unlock failed (<the unlock's message>); it is released when the SAP session ends (logoff) or by its owner" — on a failed write, on a thrown one and beside a write that landed. Every handler that locks, writes and unlocks in one call names its object; the compact update writes under the caller's own lock and has no cleanup. The failure renderer copies the four fields by their types only (`true`, a non-empty string, `{ type, name }` of two non-empty strings, a string); nothing else passes. An unlock that answers adds none. Documented in [AUTHENTICATION.md](docs/user-guide/AUTHENTICATION.md#a-tool-failure-the-methods-error-as-it-is-plus-the-step).
- **A save refused as "already locked in request …" names that request** ([#314](https://github.com/fr0ster/mcp-abap-adt/issues/314)). A tool failure whose T100 messages hold `CTS_WBO_API` 019 (already locked in a request) or 020 (a task was passed; SAP names the request that holds the object) carries `hint: { transport_request, text }`: the request number, taken from the message's values by its shape (system id, `K`, six digits), and fixed words for each number saying to pass that request as `transport_request` — only when the call sent no request or another one — the call's own `transport_request` argument, which every way a handler is invoked keeps for the call's whole run (the server's tool calls, batched and background calls, a handler group registered on its own, `HandlerExporter.getHandlerEntries()` — which now wraps every handler, with or without a resolver), and the `corrNr` of the failed request's URL, since some writes send it as query parameters the request trace does not keep. When SAP names the very request the call sent — a deleted object's entry still recorded there refuses its re-create with 019 even so — the hint is `{ text }` alone, with no `transport_request`: the entry is still in that request, passing it again does not help, and the entry is dealt with first (removed from the request with the request's tools). This holds for full and compact tools alike, since every failure is rendered in one place. Nothing is resent. A message with no value of that shape, or any other message, gives no hint. The tool descriptions are unchanged.

## [20.0.0] - 2026-10-22

The RFC transport on `@mcp-abap-adt/connection` 19 and `@mcp-abap-adt/sap-rfc-lite` 0.3.2, which compiles nothing on install: a platform without a prebuilt RFC binding no longer gets one from `npm install`. Migration: [`docs/MIGRATION-20.0.md`](docs/MIGRATION-20.0.md). Over Streamable HTTP, `state_handle` is a declared argument of every tool, and a long session keeps one server instance and its SAP session across calls ([#308](https://github.com/fr0ster/mcp-abap-adt/issues/308)).

### BREAKING

- **Dependencies: `@mcp-abap-adt/connection` `^19.0.0` (`@mcp-abap-adt/lib`, `server-runtime`) and `@mcp-abap-adt/sap-rfc-lite` `^0.3.2`** (optional, `lib`). connection 19 changes no API: it moves its own RFC dependency to sap-rfc-lite `^0.3.2`, so the tree holds one sap-rfc-lite, 0.3.2 — the one connection loads. sap-rfc-lite 0.3 has no install script and, from 0.3.2, ships no `binding.gyp`: `npm install` and `npm ci` compile and download nothing for it, also under `--ignore-scripts` and an npm that runs no unapproved install script. It carries a prebuilt binding for Linux x64 (glibc), Windows x64 and macOS ARM64, loaded at run time; its prebuilt bindings carry no path of the machine they were built on, so the RFC library is found by the operating system's loader. Windows with SAP GUI's 64-bit `sapnwrfc.dll` in `System32` needs no SDK. **On any other platform — Linux on ARM, an Intel Mac, Linux with musl (Alpine) — installing no longer builds the RFC binding** (0.2.x compiled it with the SDK and a C++ toolchain): the server installs and serves HTTP as before, and RFC is refused with `@mcp-abap-adt/sap-rfc-lite is not available` until you build a binding from sap-rfc-lite's repository and install the package you built (its README, "Installation"; [`docs/MIGRATION-20.0.md`](docs/MIGRATION-20.0.md)). The documentation says so where it stated RFC's prerequisites — [RFC Setup](docs/installation/RFC_SETUP.md), [Installation](docs/installation/INSTALLATION.md), the three platform guides, the package READMEs, Docker, the CLI options, the `--help` text and the package descriptions: no C++ toolchain and no `SAPNWRFC_HOME` before `npm install`; at run time the RFC library — SAP GUI's on Windows, else the SDK, its `lib` directory on `PATH`, `LD_LIBRARY_PATH` or `DYLD_LIBRARY_PATH` of the server process.

### Added

- **Streamable HTTP: `state_handle` is a declared argument of every tool** ([#308](https://github.com/fr0ster/mcp-abap-adt/issues/308)) on `mcp-abap-adt-http`, `-http-ro`, `-compact-http` and `-compact-http-ro`: an optional string, "The state_handle a long session, a lock or a batch answered: the call runs on the server instance that holds that state. Without it the call runs on a new instance." The pool already routed by a `tools/call`'s `state_handle` argument, but only the debugger tools declared it, so a model, which sets no header, could not reach a lock taken with `HandlerLock` or an open batch. The debugger tools keep their own declaration, required where it was; a tool that does not use the argument gets it taken out of its arguments before its handler. The `x-mcp-state-handle` header still works and still wins when both are sent; a JSON-RPC batch carrying `state_handle` is still answered `400`. The held-lock refusal and the descriptions of `HandlerLock`, `HandlerUpdate`, `HandlerDelete`, `HandlerUnlock`, `HandlerBatch`, `BatchBegin`, `DebugBatchBegin` and the compact debugger batch name the argument first, the header as the alternative. stdio and SSE register the schemas they registered before.
- **Streamable HTTP: the long session** ([#308](https://github.com/fr0ster/mcp-abap-adt/issues/308)). `SessionOpen` / `SessionClose` (`mcp-abap-adt-http`, `-http-ro`) and `HandlerSession` with `action: 'open' | 'close'` (`-compact-http`, `-compact-http-ro`), read-only, served by no stdio or SSE binary. Open keeps an instance and its SAP connection and answers `{ state_handle }`: every call carrying it runs on that instance, on its held SAP session — no new connection, no `systeminformation` lookup, no logoff between the calls; opened with the handle of an instance that already holds state, or of an open session, it answers that same handle and keeps what is held. Close answers `{ closed: true, held: { locks, batch, debug_session } }`; once that answer is written the pool takes the instance out of its index and runs the instance close on it: every connection it owns logged off — which releases the locks taken in it — awaited to each logoff's write and its answer with no timer of the server's; an open batch and its answers dropped with nothing sent; the MCP server closed. From then on the handle answers `state is not available` at once; the shutdown awaits a close still running. Close without a handle or with an unknown one answers `state is not available`. A session never closed ends at the idle bound (`--state-idle-minutes`, default 30). In batch mode — a communication batch or a debugger batch — the session tools run at once and are never recorded: open leaves the batch open, close drops it. No list tool: the model keeps its handles; the handle is a bearer secret and the server does not identify the caller. Tool counts: `mcp-abap-adt-http` 256, `-http-ro` 71, `-compact-http` 39, `-compact-http-ro` 19 (on premise).
- **The tool pages render the Streamable HTTP surface**: `docs/user-guide/AVAILABLE_TOOLS.md`, `AVAILABLE_TOOLS_READONLY.md`, `AVAILABLE_TOOLS_HIGH.md` and `compact/docs/AVAILABLE_TOOLS.md` carry a "Streamable HTTP Binaries" section — the declared `state_handle` and the session tools, from the registration the HTTP server uses — listed in each page's navigation.
- **[MIGRATION-20.0](docs/MIGRATION-20.0.md#streamable-http-held-state-by-argument-and-the-long-session), section "Streamable HTTP: held state by argument, and the long session"**: what a 19.x Streamable HTTP user sees change, and how to adopt the argument and the long session (nothing is required).

### Changed

- **The portable build takes sap-rfc-lite 0.3's binding as it is** (`npm run portable:build`; [PORTABLE.md](docs/installation/PORTABLE.md)). 0.3 reads its own `package.json` through a literal `require`, which the bundle inlines, so the bundle-time replacement of 0.2's run-time read, and the check that failed the build when that replacement did not happen, are gone. In their place the build refuses a stage holding any copy of sap-rfc-lite older than 0.3.0, naming each: such a copy cannot load inside an executable, and a package that pins an older range loads its own — so a version published before 20.0.0 (`--version`) is refused. On Linux the prebuilt binding carries no `RUNPATH`, and nothing beside it found the SDK (measured: `ldd` finds neither `libsapnwrfc.so` nor `libsapucum.so` in its folder): it now gets a `RUNPATH` of `$ORIGIN` in place of its `SONAME` entry, whose string becomes `$ORIGIN` — the binding is loaded by its path, never by that name, and an image whose `SONAME` string is shared with any other name is refused; a binding that does carry a `RUNPATH` has it rewritten as before. `--build-from-source` is gone: npm compiles nothing for sap-rfc-lite whatever it is told. Measured on Linux x64 with these packages packed before their release and staged together (one sap-rfc-lite, 0.3.2): both executables built, and `npm run portable:smoke` passes all 18 checks. Not run on Windows or macOS.
- **Handles are unique among those the pool holds** ([#308](https://github.com/fr0ster/mcp-abap-adt/issues/308)): an instance's handle (128 bits from `randomBytes`) is drawn again when the value drawn is already held, at its creation and at every rotation, so two long sessions never share a handle or an instance.

### Fixed

- **The `http` and `compact-http` READMEs said another credential "retires" a held instance; it never did.** A request carrying a handle with another credential (a renewed token, a new user and password) works on the held instance: its SAP session and its locks are kept and the new credential is put in force for its next sends (`BaseMcpServer.getConnection`); the connection is replaced only when SAP ended its session. The docs and a code comment now say so.

### Security

The repository's own install, lockfile, workflows and image build; the packages' code and dependency ranges are unchanged by this section.

- **The lockfile is refreshed within the declared ranges**, under the 7-day release age below: among others `@modelcontextprotocol/sdk` 1.32.1, `express` 5.3.0, `zod` 4.6.7, `dotenv` 18.0.8, `ws` 8.22.0, `undici` 8.12.1, `qs` 6.16.1, `xml-crypto` 6.4.0, `ts-jest` 29.4.15; a few transitive packages resolve one release back (`@napi-rs/keyring` 2.1.1, `jose` 6.2.12, `postcss` 8.5.30), because their newest releases are younger than 7 days. `npm audit` finds nothing, dev dependencies included.
- **`overrides`: `js-yaml@^3` gets `argparse` `^2.0.1`.** Jest reaches `js-yaml` 3 through `babel-plugin-istanbul` → `@istanbuljs/load-nyc-config`, and `js-yaml` 3's `argparse` 1 brought `sprintf-js` (GHSA-hp3w-g68c-fv3c, moderate, no fixed release). `js-yaml` 3 uses `argparse` only in its command-line `bin/js-yaml.js`, which nothing here runs; `load-nyc-config` calls only `.load()`. The override replaces `argparse` 1 under `js-yaml` 3, and `sprintf-js` leaves the tree.
- **`@modelcontextprotocol/inspector` is no longer a dev dependency**, and with it the 131 packages only it pulled (`vite` among them). It served one `.vscode/launch.json` configuration, now removed; [TESTING_AUTH](docs/development/tests/TESTING_AUTH.md) runs the Inspector as the user's own command (`npx @modelcontextprotocol/inspector …`), outside the checkout.
- **No dependency runs an install script.** `allowScripts` in `package.json` denies the four that have one: `esbuild` (its `postinstall` checks or fetches the binary that its platform package, an optional dependency, already installs — the portable build's suites pass without it), `@parcel/watcher` (it compiles only when asked to build from source; its binary comes from its platform package), `unrs-resolver` (its `postinstall` fetches a binding only when the platform package is missing), and `fsevents` (macOS, its `install` runs `node-gyp rebuild` though the package ships its binary). `.npmrc` sets `strict-allow-scripts=true`, so a new dependency with an unreviewed install script fails the install instead of running it (measured: with `esbuild` left out of `allowScripts`, `npm ci` stops with `ESTRICTALLOWSCRIPTS`). npm reads these settings in full from 11.19.0; npm 10, bundled with Node.js 22, reads none — so CI and the release workflow install with `npm ci --ignore-scripts` — and install the packed tarballs, outside the checkout and its `.npmrc`, with `--ignore-scripts` too — and the from-source instructions ([Installation](docs/installation/INSTALLATION.md#from-source-development) and the three platform guides) say the same. `.npmrc` does not set `ignore-scripts=true`: it would also skip the packages' own `prepublishOnly` gate. `docker/Dockerfile` and `docker/Dockerfile.inspect` (the Glama reference image) install with `--ignore-scripts` too, and the portable build's two installs as well: no package of the production tree needs an install script, and the Glama image's one (`tldjs`, under `mcp-proxy`, which would refresh its public-suffix list from the network) is not needed — measured: the image built from `core` 19.2.0 answers `--version`, and `mcp-proxy` starts.
- **New versions age before they are resolved** (npm 11.19.0 and later): `.npmrc` sets `min-release-age=7`, except for the project's own `@mcp-abap-adt/*` scope, whose packages are released to each other the same day (`min-release-age-exclude`); their dependencies still wait the 7 days.
- **Nothing calls `npx`**, which fetches from the registry what it does not find installed: the scripts of the root and of the seventeen packages call `biome` and `tsc` from the installed dependencies, the pre-commit hook calls `lint-staged`, the workflows lint through `npm run lint:check`, and the suites that run a script through `tsx` start this Node with tsx's own CLI resolved from `node_modules`.
- **CI and the release workflow gate on `npm audit --audit-level=moderate`**: any known advisory of moderate severity or above fails the run, dev dependencies included — they run in CI and on every developer's machine. **Every job has a `timeout-minutes`** (45 for the test jobs, whose slowest cell takes about 21 minutes; 10 for the release job). `src/__tests__/unit/ci/workflowInventory.test.ts` holds the workflows, the package scripts, the git hook, `allowScripts` (one entry per dependency with an install script, each denied) and `.npmrc` to all of this; [GitHub Actions](docs/deployment/GITHUB_ACTIONS.md) says so.
- **The release guide and the migration note say the same**: [RELEASE.md](docs/deployment/RELEASE.md) installs with `npm ci --ignore-scripts` (then `npm run prepare` for the hook) and its "What the workflows check" names the whole-tree audit at moderate, the `--ignore-scripts` installs, the job timeouts and the Glama reference image; [MIGRATION-20.0](docs/MIGRATION-20.0.md#building-from-a-checkout-no-install-script-runs), "Building from a checkout", says what a contributor installing this repository does now.

## [19.2.0] - 2026-10-21

### Changed

- **Package listings with `include_descriptions: true` read the walk as single requests, several at a time, instead of ADT batch envelopes plus a metadata read per object** — `GetPackageContents`, `GetPackageTree` and compact `HandlerGet` part `contents`, on any system. Inside one envelope SAP answers the node structure parts after the first with other parts' `DESCRIPTION` texts, so the batched walk could not use them and read every object's metadata instead; a node structure sent alone carries its own. Each description is now the node structure's own short description, the one the sequential path always answered — in the logon language; the metadata read answered `adtcore:description` in the object's master language, so on a system whose objects are mastered in another language the text changes language (measured: 1 057 of the 1 251 objects both describe). Measured on an on-premise system: a flat package of 2 033 objects 24.3 s → 1.2 s, a three-level package of 2 282 objects 36.2 s → 6.3 s; every description equal to the sequential read's, and objects of types the metadata read did not cover (about a third of that flat package) now carry theirs. Without descriptions nothing changes: one envelope per phase of each level.
- **Dependencies: `@mcp-abap-adt/adt-clients` `^37.0.0`, `@mcp-abap-adt/adt-strategies` `^0.15.0`, `@mcp-abap-adt/interfaces-adt` `^20.1.0`** (`@mcp-abap-adt/lib`; `compact-modify` for `interfaces-adt`). adt-clients 37's `getSystemInformation` answers present, absent (`404` only) or failed; `GetServiceBindingPreviewUrl` reads it so: a `404` gives a URL without a client or language, as before, and any other status is reported beside the URL as `system_information_failure` (a `401` ends the call). A `405`, a `501` or a `2xx` that is not the record were read as absent before and are now reported as that failure. adt-strategies 0.14.0 refuses an answer to a message read that is no message class document (`ADT_OBJECT_NOT_FOUND`); `GetMessageClassMessage` answers that verdict. adt-strategies 0.15.0 adds `analyseObjectProperties`, which `GetTransaction` passes.
- **A failure a reading raised on a `2xx` answer carries `raw_body` only with `detail: 'raw'`**, for every tool. SAP did not refuse there: its body is an ordinary document, and the failure's message, code and messages already say what is wrong with it — measured: `GetMessageClassMessage` for a number its class does not hold answered 613,386 bytes, now 312. A refusal SAP made (any other status) carries `raw_body` at every `detail`, as before; nothing else in a failure changes. A tool without a `detail` parameter answers such a failure without the body.
- **A new package, `@mcp-abap-adt/server-runtime`: the launch code of every server** ([#303](https://github.com/fr0ster/mcp-abap-adt/issues/303)). The stdio launcher, `StdioServer` and the destination layer (`/stdio`, `/stdio/server`, `/auth`), the Streamable HTTP launcher and server (`/http`, `/http/server`) and the HTTP+SSE launcher and server (`/sse`, `/sse/server`) moved there from `@mcp-abap-adt/core`, `http` and `sse`, unchanged. It has no command, and you never install it yourself: every server package depends on it and installs it. The release is eighteen packages; the twelve binaries, their names, options, tool sets and versions are unchanged.
- **No server package depends on another** ([#303](https://github.com/fr0ster/mcp-abap-adt/issues/303)). The nine wrappers (`compact`, `compact-ro`, `core-ro`, `compact-http`, `compact-http-ro`, `http-ro`, `compact-sse`, `compact-sse-ro`, `sse-ro`) no longer depend on `core`, `http` or `sse`: each of the twelve binary packages depends on `server-runtime`, `@mcp-abap-adt/lib`, `background-runs-memory`, `responsible-rules` and its own compact halves. `lib` is in `dependencies` of the twelve binary packages only; `server-runtime`, `compact-readonly-entries`, `compact-modify`, `background-runs-memory` and `responsible-rules` take it as a peer dependency (and `server-runtime` takes `background-runs-memory` and `responsible-rules` the same way). An embedder that installs `compact-readonly-entries` (with or without `lib`) gets one `lib` as before: npm installs a missing peer.
- **The eight Streamable HTTP and SSE server packages — `http`, `compact-http`, `http-ro`, `compact-http-ro`, `sse`, `compact-sse`, `sse-ro`, `compact-sse-ro` — now install `@mcp-abap-adt/auth-broker`, `@mcp-abap-adt/auth-stores` and `@mcp-abap-adt/interfaces-auth-broker`**, through `server-runtime`, whose dependencies they are, for the stdio destination layer. None of them loads them: only the runtime's stdio paths reach them (`dependencyRule.test.ts`).
- **`@mcp-abap-adt/core` (`.`, `/launcher`, `/auth`), `@mcp-abap-adt/http` and `@mcp-abap-adt/sse` (`.`, `/launcher`) keep their exports, as re-exports of `server-runtime`'s paths.** Their `StdioServer`, `StreamableHttpServer` and `SseServer` still answer their own package's version when constructed without one. Their launcher paths (`@mcp-abap-adt/core/launcher`, `@mcp-abap-adt/http/launcher`, `@mcp-abap-adt/sse/launcher`) take 19.1.0's options: `main({ toolSet, program, version })` and `launch(config, { toolSet, program, version }, deps)` compile and run as before — `packageName`, the package a second copy of `lib` asks to reinstall, is optional there and defaults to that path's own package; a value given passes through. On `server-runtime`'s own paths (`/stdio`, `/http`, `/sse`) `packageName` is required.

### Fixed

- **`GetTableContents` (and compact `HandlerGetData` with `object_name`) answers the rows asked for and the table's true row count** ([#302](https://github.com/fr0ster/mcp-abap-adt/issues/302)). It read `/sap/bc/adt/datapreview/ddic?rowNumber=N`, which, measured on an on-premise system (BASIS 816), answers N+1 rows and `totalRows` 0 — a table of four rows asked for two answered three and `total_rows: 0`. It now reads the freestyle preview (`/sap/bc/adt/datapreview/freestyle?rowNumber=N`, as `GetSqlQuery` does) with `SELECT * FROM <table>`, which answers at most N rows and the true `total_rows` (measured: the same table, two asked → two rows, `total_rows` 4). The answer's shape and `detail` levels are unchanged; `row_number` is the `max_rows` asked.
- **`GetMessageClassMessage` answers the one message, not the whole class** ([#302](https://github.com/fr0ster/mcp-abap-adt/issues/302)). ADT answers a message read with the class document, every message in it (measured: 613,165 bytes for one message of a class of 900), and the tool handed that document on under `metadata`. It now reads the message numbered `msgno` out of that one answer and answers its fields under `message` — `msgno`, `msgtext`, `selfexplainatory`, `documented`, `lastchangedby`, `lastmodified`, `name` and any other the system gives the message (measured: 280 bytes). New `detail` parameter: `full` adds the message element as parsed, its links included; `raw` answers the class document as SAP sent it. A number absent from the class is still refused (`ADT_OBJECT_NOT_FOUND`). **The answer's shape changed:** `message` replaces `metadata` and `part`, and `detail: 'raw'` gives the class document as SAP sent it.
- **`GetTransaction` reads the transaction** ([#302](https://github.com/fr0ster/mcp-abap-adt/issues/302)): it answered `{"message":"Not implemented"}` as a success. It now reads the transaction's object properties in one request (`getUtils().getObjectProperties` of `/sap/bc/adt/vit/wb/object_type/trant/object_name/<name>`) and answers the transaction under `object` (`name`, `text`, `type`, `package`, …) and its facets under `properties` in the system's order — application component chain, package chain, type, owner, language, creation and the rest, each with `facet`, `name`, `displayName` and, where given, `text` (measured on premise: 200, 22 facets). New `detail` parameter: `full` adds the document's parse, `raw` the document. The read passes `analyseObjectProperties` (adt-strategies 0.15.0): a `200` that is no object properties document holding the object (an empty body, a sign-in page, a truncated document) is refused `ADT_OBJECT_NOT_FOUND`. A name the system does not know is SAP's refusal as it came (measured: `422`, `ExceptionUnprocessableEntity`). It no longer promises the program, screen or authorization object.
- **A wrapper installed together with its former base loaded two copies of `@mcp-abap-adt/lib`, and its tool calls were refused** ([#303](https://github.com/fr0ster/mcp-abap-adt/issues/303)). With 19.1.0, installing a wrapper and its base globally in one command (`npm install -g @mcp-abap-adt/core @mcp-abap-adt/compact`, likewise `http` with `http-ro`, `sse` with `compact-sse-ro`, …) put the base at the global root with its own `lib`: the server entered a request in one copy and the handlers read the other, so no request state was shared (measured for compact + core, http-ro + http, compact-sse-ro + sse), and a compact create was refused with `system_context_missing`. What made the second copy was one binary package depending on another; 19.2.0 has no such dependency. Measured with the packed release, every layout loads one copy and shares the request state: global, a wrapper with its base in one command or in two (either order); local, hoisted and `--install-strategy=nested`; a runtime at a later patch than the binary; an embedder's `compact-readonly-entries` with `lib`. **A second copy now stops the start**, before any parameter is read — `--version` and `--help` included — with exit `1` and one line on stderr: `Two copies of @mcp-abap-adt/lib are loaded in this process (<file>, <file>): reinstall <package> (npm install -g <package>).` (`lib` itself refuses nothing, so an embedder sees no change.) **If you installed a wrapper and its base in one command before 19.2.0,** update both to 19.2.0 — in one command (`npm install -g @mcp-abap-adt/core @mcp-abap-adt/compact`) or each on its own: measured, both layouts load one copy on 19.2.0.
- **The portable build builds again, and its smoke check checks what it exists to check** (`npm run portable:build`, `npm run portable:smoke`; [PORTABLE.md](docs/installation/PORTABLE.md)). With `@mcp-abap-adt/sap-rfc-lite` 0.2.3 and later the build stopped at `the RFC addon was not built`: the package installs a prebuilt binding under `prebuilds/<platform>-<arch>/` and compiles nothing, and the build looked only for a compiled `build/Release/sapnwrfc.node`. It now takes the binding the package's own loader resolves (a compiled one first, else the prebuilt), rewrites whatever library search path it carries to its own folder, and keeps `--build-from-source` for a compile against your SDK; no C++ toolchain is needed otherwise. Inside the executable sap-rfc-lite's run-time read of its own `package.json` failed, so no RFC call could load the stack; its version is now fixed at build time, as core's is. The smoke's MCP and RFC checks failed since 19.0.0, whose stdio logs on at its start: MCP `initialize` and `tools/list` now run in inspection-only mode (no destination, nothing connected; the compact server's count is no longer a fixed 25), and the RFC check reads the start against a host that does not resolve, which must stop at the RFC logon naming its key (`RFC_COMMUNICATION_FAILURE`) — a module or SDK that does not load reads `could not be connected at start: Error`. Measured on Linux x64 with the published 19.1.0 (`--version=19.1.0`; 19.2.0 is not on npm yet): both executables built from the prebuilt binding and every check passed; with the SDK library taken out of `nwrfcsdk/lib` the RFC check failed. Not run on Windows or macOS.

## [19.1.0] - 2026-10-21

### Changed

- **Package listings answer no descriptions unless asked: `include_descriptions` defaults to `false`** in `GetPackageContents`, `GetPackageTree` and compact `HandlerGet` part `contents`, which takes the parameter now ([#300](https://github.com/fr0ster/mcp-abap-adt/issues/300)). **`GetObjectInfo` takes `include_descriptions` too** (default `false`): its leaves carry a description only when `true`, on the batched path from each leaf's metadata as before; `enrich` (the search for each node's description and package) is unchanged. Whether to pay for the descriptions is the consumer's choice; by default the server answers the fastest listing. With `include_descriptions: true`, on a destination that serves ADT batch, each description is read from the object's metadata, one read per object, in one more envelope after the walk: measured on an on-premise system, about 23 s for a flat package of 2 033 objects whose walk alone takes about 1.5 s. Without a communication batch the node structures are asked with descriptions only when `true`. Migration: a consumer that relied on the descriptions — of package objects or of `GetObjectInfo`'s leaves — passes `include_descriptions: true`.

### Fixed

- **`include_descriptions: false` no longer reads object metadata on the batched path** of `GetPackageContents` and `GetPackageTree`: the metadata pass ran for descriptions the answer did not carry. Inside one envelope SAP answers almost every node structure part after the first with other parts' `DESCRIPTION` texts (measured: 2 023 of 2 033 objects of one package), so those parts' descriptions stay unused and the descriptions come from the metadata.

## [19.0.0] - 2026-10-21

The server split by transport and tool set into packages of their own — seventeen packages, twelve binaries — on the 6.0 auth chain (`auth-broker` 5, `auth-providers` 6, `auth-stores` 5) and the removal chain (`connection` 18, `interfaces-adt-connection` 3, `interfaces-adt` 20, `adt-clients` 36): the system type required, the low set gone, a logoff at every session end, no cancellation of a started tool. Migration: [`docs/MIGRATION-19.0.md`](docs/MIGRATION-19.0.md).

### BREAKING

- **A package per transport and tool set; the binary fixes both.** `@mcp-abap-adt/core` (`mcp-abap-adt`) serves stdio only; Streamable HTTP is `@mcp-abap-adt/http` (`mcp-abap-adt-http`), HTTP+SSE `@mcp-abap-adt/sse` (`mcp-abap-adt-sse`); the compact tool set is `@mcp-abap-adt/compact`, `compact-http` and `compact-sse`; the read-only sets are `@mcp-abap-adt/core-ro`, `http-ro`, `sse-ro`, `compact-ro`, `compact-http-ro` and `compact-sse-ro` (bins `mcp-abap-adt-ro`, `-http-ro`, `-sse-ro`, `-compact-ro`, `-compact-http-ro`, `-compact-sse-ro`). Publish order: `RELEASE.md`.
- **`--transport` is gone** (and `MCP_TRANSPORT`, YAML `transport`): any value stops every binary at start, naming the binary to run. **`--exposition` is gone** (either spelling, YAML `exposition`, compact's `ro` / `rw`): passing it stops the start with one sentence per word naming the package that serves what was asked. The debugger is no longer opt-in: every write binary serves it; the `-ro` binaries serve no debugger, no background run and no high tool.
- **Each binary reads only its own parameters**: another binary's option stops the start in its CLI and YAML forms, naming the binary that serves it; its environment variable is not read. Values are checked in every form (a bad port or flag is refused at start; TLS needs `--tls-cert` and `--tls-key` together). A config file that mixes `transport`, `mcp`, `http:` and `sse:` keys is refused by every binary.
- **The system type is required** (`--system-type`, `SAP_SYSTEM_TYPE`, YAML `system-type`: `onprem`, `cloud`, `legacy`): no default, never guessed from the credential (a `jwt` destination is no longer taken for cloud) or the URL. A stdio destination does not start without it, nor does a Streamable HTTP or SSE binary (exit `1` before anything listens). Inspection-only stdio needs none and filters no tool. `system_type_required` is new.
- **The low set is gone from `mcp-abap-adt`, `-http` and `-sse`** (112 tools, the `*Low` reads of the system group included): use the compact binary of the transport, which does what the low set did, a step at a time; the migration note maps every low tool to its compact call. `LowLevelHandlersGroup`, `HandlerExporter`'s `includeLowLevel` and the `'low'` handler set are gone from lib.
- **HTTP and SSE take credentials only from the `x-sap-*` headers** — of each request (Streamable HTTP), of the `GET` that opens each SSE connection (SSE). No destination, no broker, no store, no login over HTTP or SSE: `x-mcp-destination` is answered `400`, `--allow-destination-header` and the default destination are gone, and the `service-keys` / `sessions` mounts are not read.
- **stdio no longer serves `jwt` / `none`** (a token you hold): such a destination stops the start, with the hint to send the token in `x-sap-jwt-token` to `mcp-abap-adt-http` / `-sse`, or to create the session with `mcp-auth`. stdio serves `basic`, `snc` and `jwt` / `authorization_code`.
- **Only the chain's own session format is read** (auth-stores 5): a session record of an older format stops the start, naming the destination, with the `mcp-auth` command that regenerates it. Removing `SAP_ISSUED_*` is no longer a remedy.
- **stdio connects at its start**, before the MCP transport opens — the startup check builds the credential, the interactive login happens then, the system information is asked — and any start failure ends the process with exit `1`. A shutdown during the start exits `1`.
- **The responsible person, the user and the system** are asked of the system (`systeminformation`) once per destination, when its connection is created, on-premise and on ABAP Cloud alike, and the system's answer wins over anything configured. On-premise, when the system gives no information, the responsible if stated, else the login, else `system_user_unknown`; on ABAP Cloud no information is an error (`cloud_without_systeminformation` for a `404`, else `system_lookup_failed`). A `401` is answered as it came. These rules are `@mcp-abap-adt/responsible-rules`, which the servers pass; **lib applies none**: an embedder looks nothing up and requires no system kind unless it passes the resolver and the rules.
- **A tool call cannot be cancelled.** A client's cancel aborts nothing: the call runs to its end, its tool once. **The client's close (stdio's stdin, an SSE stream) and the process shutdown log off every ADT session at once** and interrupt the running tools — nothing waits for a running tool, no state undo is sent — then exit; 18.x waited up to 30 s. Over Streamable HTTP a dropped request closes nothing: the instance ends after its work, or at its state's stop or the idle bound. A crash outside a tool runs the forced close too.
- **An instance's calls on its connection run one at a time**, and **only `LOCK` and `UNLOCK` are sent stateful**: writes under a lock and activation go stateless. The `session_id` / `session_state` parameters and `GetSession` are gone; `HandlerLock` answers no `session_id`.
- **A tool's failure is the method's error as it is, plus the step** where it arose; a method's own throw is `client_threw`, never SAP's answer; a SAP refusal is no longer turned into an empty result, `null` or "not found"; tools reading several items carry each item's failure, and a `401` ends the whole call.
- **No deadline of the server's or the libraries'**: `SAP_TIMEOUT_*` are not read; no login timeout (it was 30 s; `--login-timeout` is the opt-in bound) and no shutdown deadline (`--shutdown-timeout`, no default).
- `RuntimeRunClassWithProfiling` and `RuntimeRunProgramWithProfiling` are deleted: `RuntimeRunClass` / `RuntimeRunProgram` with `profile: true`. `ResumeLeftoverSession` does not exist: a stdio process takes up its destination's one leftover session at its start.
- `@mcp-abap-adt/compact-readonly` is renamed `@mcp-abap-adt/compact-readonly-entries` (the same exports).
- **Docker: one image per binary** (`docker/Dockerfile`, build argument `VARIANT`, context `docker/`); the 18.x image (`--allow-destination-header` over HTTP) is gone. Destinations are served by a stdio image only; every image needs the system type; compose publishes the listener ports on the host's loopback only.
- **Embedders**: lib's chain takes no request signal (`IAbapRequestOptions.signal`, `IAdtClientOptions.signal`, `ADT_REQUEST_ABORTED` and `IAdtError.refusal` are gone); `AbapConnection` answers `unknown` by default; on an injected connection an operation that needs an ABAP session of its own takes it only from `freshConnection` (called with no argument), and is refused without it; `ConnectionContext` replaces the destinations argument; `AuthBrokerFactory`, `IDestinations` and the destination layer moved to `@mcp-abap-adt/core/auth`; `StreamableHttpServer` and `SseServer` moved to `@mcp-abap-adt/http` / `@mcp-abap-adt/sse`; `ServerConfigManager`, `ArgumentsParser`, `showHelp` and the transport parsing left lib; `makeAdtRequestWithTimeout`, `getTimeout`, `getTimeoutConfig`, `restoreSessionInConnection`, `describeAuthError` and `maskSensitiveValue` are gone. The note lists every change of the public surface.

### Added

- **Tool search texts beside each description** (#270, #271): every tool of every set carries `keywords` (for lexical search, BM25: the terms, synonyms and object kinds users ask with) and `semantic` (for vector search: what a user wants when the tool is the answer), from one table, `tools/tool-search.json`, shipped and bundled. `tools/list` carries them on each tool as `_meta["mcp-abap-adt/search"]`; lib exports them as `@mcp-abap-adt/lib/tool-search` (`toolSearchText(name)`, `toolSearchTexts()`). A client that knows none of it reads `description` as before. Two labelled query sets, for a reader and a developer, are run by BM25 over name, parameters and keywords in every test run, and by vectors over `semantic` through a local Ollama where one answers: the tuning set (the #270 and #271 cases among them) finds every required tool within the top 10 read and top 5 write tools — a regression guard on those queries —, and the held-out set, never used to tune the texts, gets no worse than its recorded baseline. See [`docs/user-guide/TOOL_SEARCH.md`](docs/user-guide/TOOL_SEARCH.md).
- **`@mcp-abap-adt/lib/adt-headers`**: the server's ADT request-header machinery for embedders that call adt-clients members themselves — `DEFAULT_ADT_HEADERS` (the starting pair per operation, with `AdtOperation` / `adtOperation`), `AdtHeaderPairs` / `AdtHeaderPort` (the pairs a system named in a `406` / `415`, kept per system and operation), `adtSystemKey` (the system key the server uses) and `withAdtHeaders` (a call with the system's pair, sent once more with the type SAP named). A `406` with T100 `SADT_RESOURCE` 037 names nothing and is not corrected. See [`docs/architecture/REQUEST_HEADERS.md`](docs/architecture/REQUEST_HEADERS.md).
- **Background runs**: `background: true` on `RuntimeRunClass`, `RuntimeRunProgram` and compact `HandlerProfileRun` — the run goes on an ABAP session of its own and the call answers a `run_handle` at once; `GetBackgroundRun`, `ListBackgroundRuns`, `DiscardBackgroundRun` (compact `HandlerBackgroundRun*`). Kept by `@mcp-abap-adt/background-runs-memory` (new), 16 per caller, in the process's memory; an embedder passes an `IBackgroundRuns` of its own.
- **Leftover SAP sessions (stdio)**: a runtime file per HTTP session the server holds, deleted only once its logoff completed — written, and its `flushGoodbye()` settled (SAP answered it or its connection failed), never on the write alone; `LogoffLeftoverSession` deletes its file the same way — so a process killed from outside, or one the forced close ended before its logoffs were answered, leaves a record: the next start takes up the destination's one leftover session, and `ListLeftoverSessions` / `LogoffLeftoverSession` (compact `HandlerLeftoverSession*`) list and log off the rest, sending nothing to SAP to learn who calls. The files are bearer secrets (owner-only on Linux and macOS).
- **A `timeout` on the approved long reads** (`GetWhereUsed`, `SearchObject`, `SearchSource`, `GetPackageContents`, … — the list in the note; compact `HandlerWhereUsed`, `HandlerSearch`, …): seconds, no default; each runs stateless on an ABAP session of its own, logged off when it ends; when the `timeout` passes its session is logged off and the call answers `timed_out: true`.
- `UpdatePackage` and `DeletePackage` (high) for what `UpdatePackageLow` / `DeletePackageLow` did; `DeletePackage` asks the deletion check first.
- Compact as the low set's analogue: `HandlerUpdate` under a `lock_handle`, `HandlerLock` / `HandlerUnlock` for `BEHAVIOR_IMPLEMENTATION`, package create / update / delete / check, `HandlerValidate` and `HandlerCheckRun` for packages and function modules, `source_code` to check unsaved source, the creation parameters of a class (`superclass`, `final`, `create_protected`), `HandlerGet`'s `object_structure`, `node_structure` and `virtual_folders` parts; `HandlerTransportSortAndCompress`, `HandlerTransportMoveObjects` and `HandlerGet` of a `TRANSPORT`; `HandlerDeletionCheck` (`object_type`, `object_name`), the one deletion-check request, SAP's verdict as it came (29 compact tools, 17 that change nothing).
- `--renewal=refresh-then-login|refresh-only`, `--browser` mapped by the platform (`system`, `auto`, `chrome`, `edge`, `firefox`, `none`, `headless`) and `--browser-program`, `--login-timeout`, `--shutdown-timeout`, `--auth-debug` (stdio, command line or YAML only).
- `@mcp-abap-adt/responsible-rules` (new): the servers' rules for the responsible, the user and the system, and the system type row.
- **RFC through a message server and a logon group** (stdio): `SAP_MSHOST`, `SAP_MSSERV`, `SAP_SYSID`, `SAP_GROUP`, `SAP_SAPROUTER` — also `--mshost`, `--msserv`, `--sysid`, `--group`, `--saprouter` and YAML `mshost`, `msserv`, `sysid`, `group`, `saprouter`, with `--connection-type`'s precedence (the `--env` / `--env-path` `.env` joins the environment) — reach connection 18's `SapConfig` as configured. The server adds no default (`group`'s `PUBLIC` is connection's) and checks nothing: `mshost` with neither `msserv` nor `sysid` is connection's refusal, naming both, as it came (a stdio start stops with its words). With `mshost` no RFC host or system number comes from the URL and `SAP_SYSNR` is not read. lib's `getConfig()` reads the five from the environment; the HTTP and SSE binaries refuse their CLI and YAML forms like every destination option. Implemented and unit-tested, not yet measured on a live system (as of 2026-10-20).
- Twelve MCP Registry entries, one per server package.
- Compact `HandlerProfileSchedule`: one `POST /sap/bc/adt/runtime/traces/abaptraces/parameters` with the profiling flags (all optional), answering `{ success, profiler_id }`; a `2xx` without a `Location` header is a failure with `step: "schedule trace"`. Recorded in batch mode.
- **Batch mode**, in every binary (the `-ro` ones included) on every transport: `BatchBegin`, `BatchEnd`, `BatchAnswers` (compact: `HandlerBatch` with `action: 'begin' | 'end' | 'answers'`). While a batch is open each call none of whose requests depends on another's answer is recorded instead of sent, answers nothing and takes the next number (from 1, in the order made; one number per call, whatever it put into the batch); every other call is refused (`batch_not_recordable`, `batch_no_timeout`) and takes no number. A batch holds one kind of request — LOCK, UNLOCK or stateless, as its first recorded call decides — and a call of another kind is refused `batch_other_kind` ("<tool> is a <kind> request; this batch holds <kind> requests — record it in the next batch"), no number: each phase (create, lock, write, unlock, read back, activate; a unit-test run's start, status, result; a trace's schedule, then the run under it) is its own batch. `BatchEnd` (and `HandlerBatch` `end`) sends the recorded calls in one ADT batch envelope on the instance's connection with the credential in force then, holds that connection for the whole send, leaves batch mode whatever happens, splits SAP's answer by number into the map and answers `{ recorded, sent, received }` — or its own error, with no map: the envelope's failure as it came, `batch_parts_mismatch` ("<received> of <sent> parts came; the answers cannot be matched to the calls") or `batch_unsplit` ("the envelope's answer could not be split into the calls' parts"), every number of the batch then answering that error; nothing is retried or sent twice (a part answered `401`, `406` or `415` is that call's answer). `BatchAnswers` (`number` or `numbers`) reads the map by number: a number's answer — the answer the tool gives outside batch mode for what SAP answered — is built by its handler when the number is first read (the numbers of one call in parallel) and kept, until the next `BatchEnd` replaces the map; a request the handler would send then is refused `batch_ended`. Only LOCK and UNLOCK go stateful, as adt-clients sends them. `BatchBegin` answers the instance's `state_handle`; over Streamable HTTP it travels in the `x-mcp-state-handle` request header on every call of the batch (the header first, else a `tools/call`'s `state_handle` argument, as the debugger tools send it). Which calls are recorded is `tools/batch-handlers.json` (170 entries, listed in [`docs/user-guide/BATCH_MODE.md`](docs/user-guide/BATCH_MODE.md)), and every tool's description ends with one sentence saying how it behaves in batch mode: recordable, recordable for the arguments it names, or run outside batch mode. `--batch-keep-raw-parts` (`MCP_BATCH_KEEP_RAW_PARTS`, YAML `batch.keepRawParts`, default off) keeps SAP's raw parts beside each answer. The instance's end (its client's close, the pool letting it go, the process shutdown) or the held state's idle bound drops an open batch: nothing recorded is sent, the map goes with it. An embedder gives each instance its owner (`batch: new InstanceBatch({ keepRawParts })`); without one the batch tools answer `batch_mode_unavailable`. New refusals: `batch_mode_unavailable`, `batch_mode_on`, `batch_mode_other`, `batch_mode_off`, `batch_not_recordable`, `batch_other_kind`, `batch_no_timeout`, `batch_ended`, `batch_parts_mismatch`, `batch_unsplit`.
- **The debugger batch** (full set `DebugBatchBegin`, `DebugBatchEnd`; compact `HandlerDebugBatch` with `action: 'begin' | 'end' | 'answers'`; no `-ro` binary): at an ABAP stop, step, step to line, stack, variables, child variables, stack position and setting a variable are recorded — one request each, a full-set step with no stack read after it — and the end sends them in one debugger batch envelope on the stop's connection, splits the answer into the map (its numbers read with `BatchAnswers` or `HandlerDebugBatch` `answers`, each built when read), ends the batch whatever happens and answers `{ recorded, sent, received }` or its own error, as `BatchEnd`; the debug session's stop and view stay as they were. At an AMDP break the same batch records step over, continue and the data preview of a table variable — full set `AmdpDebugStep`, `AmdpDebugGetTable`; compact `HandlerDebugStep` / `HandlerDebugMaintain` of `kind: 'amdp'` — and the end sends them on the AMDP session's command connection; begin works on the ABAP stop when one is held, else on the AMDP break, and a batch records at its own stop only. Every other tool is refused while it is open. Begin needs an ABAP stop or an AMDP break; one batch of either kind at a time (`batch_mode_on`, `batch_mode_other`). See [`docs/user-guide/DEBUGGER.md`](docs/user-guide/DEBUGGER.md).

### Changed

- **`BatchEnd` (and `DebugBatchEnd`, `HandlerBatch` / `HandlerDebugBatch` `end`) only sends, receives and splits; a number's answer is built when it is read.** `BatchEnd` answers `{ recorded, sent, received }` or its own error — the envelope's failure as it came, `batch_parts_mismatch`, `batch_unsplit` — and with its error there is no map: every number of that batch read answers the same error, a credential refusal and a failure before the envelope included. `BatchAnswers` resumes each asked number's handler with its parts, the numbers of one call in parallel, and keeps the answer, so a handler runs once; a handler never read is awaited by nothing and goes with its map. Over Streamable HTTP a `HandlerLock` read by number is held by the instance only while the SAP session its envelope went out on is still the instance's; a lock never read, or one of a lock batch whose `BatchEnd` failed, stays in SAP until that session's logoff, and an unlock never read leaves its handle in the instance's held locks after SAP unlocked it (a later write under it is sent and SAP refuses it; over Streamable HTTP the pooled instance stays held until it ends) — read every lock number and every unlock number before the next phase's `BatchEnd`.
- Tool descriptions state only what each tool does, its parameters and its result, in every set (full, `-ro`, compact, batch, debugger); the sentence appended for batch mode is one of "Recordable: …", "When …, recordable: …" or "Runs outside batch mode.", and `descriptionsFunctional.test.ts` holds every served description to the rule.
- **Tool descriptions name the function on what the parameters name** (#270, #271): "Reads the CDS view (or classic DDL view) named by ddl_name …", "Lists where the object named by object_name and object_type is used — a class, …, function module (BAPI included), … CDS DDL source …", "Removes the entry of the object named by object_name and object_type from the transport task named by transport_number …"; `RuntimeListFeeds` leads with the short dumps of a program, a user and a time range; the unit-test writers lead with the carrier and its ABAP Unit test classes. `[read-only]` means the tool changes no repository object (source, metadata, transports), as in the `-ro` binaries. Every such tool carries it (every `Get<Type>`, the `Check<Type>` syntax checks, the ATC status and findings, the local includes, compact's reads; the runtime reads, the background-run and leftover-session lists beside their `[runtime]` or `[session]`, every debugger tool beside its `[debug]`, the runs of code and tests (`RuntimeRunClass`, `RuntimeRunProgram`, `Run…UnitTest`, `RunATC`, compact's `HandlerUnitTestRun` and `HandlerProfileRun`), the trace scheduling, the background-run discard, the leftover-session logoff and the batch tools; only a tool that creates, updates, deletes, activates, locks, unlocks or edits a transport lacks it; `GetPackageTree` was `[high-level]`), no description names another tool (the `Activate<Type>`, version, transport, ATC, message-class and background-run tools did), and no first sentence is built around "an ABAP object". `descriptionsFunctional.test.ts` now also refuses another tool's name, a tool that changes no repository object, or a debugger tool, without `[read-only]`, a first sentence two tools of a set share, and a vague subject in it.
- The auth chain: `@mcp-abap-adt/auth-broker` `^5.0.6`, `@mcp-abap-adt/auth-providers` `^6.0.2`, `@mcp-abap-adt/auth-stores` `^5.0.1`, `@mcp-abap-adt/auth-errors` `^2.2.1`, `@mcp-abap-adt/interfaces-auth` `^7.5.0`, `@mcp-abap-adt/interfaces-auth-sap` `^3.4.0`; only core depends on the broker and the stores. The ADT chain: `@mcp-abap-adt/connection` `^18.0.1`, `@mcp-abap-adt/interfaces-adt-connection` `^3.0.0`, `@mcp-abap-adt/interfaces-adt` `^20.0.0` (root and `compact-modify`), `@mcp-abap-adt/adt-clients` `^36.0.2`, `@mcp-abap-adt/adt-strategies` `^0.13.0`. adt-clients 32's two new result slots of the class, program, function group and include sets, `enhancementElements` and `enhancementOptions`, are read `verbatim`.
- `@mcp-abap-adt/adt-clients` `^36.0.2` (a credential refusal rethrown by every member; a batch corrects and resends nothing; an envelope that fails as a whole rejects every part with its one error, whose `request` is the envelope's own; the `Accept` and `Content-Type` of 32 members — create, update, delete, check, activate, the deletion check, the where-used, node structure and virtual folder reads, the data previews, the transport actions, the debugger's requests, the trace scheduling, abapGit's link and pull — are the caller's `options.headers`, and no request is negotiated, corrected or remembered; `extractSupportedAccept` / `extractSupportedContentType` read the types a `406` / `415` names — only SAP's list after `Accepted content types:` / `Supported Media Types:`, never the refusal's own `content-type`; since 36.0.2 three requests SAP refused are fixed, measured on premise: the enhancement's `check` sends the `chkrun:checkObjectList` document under Accept `application/vnd.sap.adt.checkmessages+xml`, Content-Type `application/vnd.sap.adt.checkobjects+xml` — `application/vnd.sap.adt.checkrun.v1+xml` as both was refused `415`, and the server's default pair for it is the new one —, the feature toggle's `validate` sends Accept `application/vnd.sap.as+xml`, and the application log's `getObject` / `getSource` send Accept `application/vnd.sap.adt.blues.v1+xml` / `application/json`, where `application/xml` was refused `406`), `@mcp-abap-adt/connection` `^18.0.1` (a session SAP replaced logs off the session that replaced it before its cookies are dropped), `@mcp-abap-adt/sap-rfc-lite` `^0.2.3` (prebuilds for Linux glibc and win32-x64), `@mcp-abap-adt/interfaces-auth-sap` `^3.4.0`.
- A tool call that fails on authentication answers JSON (`authentication_failed`, `destination_refused` or one of the server's own refusals); no error's message reaches an answer or a log line, and the startup summary shows a secret by its presence only.
- A failed write to the `--env` / `--env-path` file fails the request; a named destination's failed write logs one stderr line whatever `DEBUG_AUTH_LOG` says.
- A function group create that SAP refuses `400` "Interface SAPL… has not been created" reads the group back and answers done when it is there (`CreateFunctionGroup`; compact `HandlerCreate` answers the `400` as it came — read the group with `HandlerGet` part `metadata`).
- **Breaking for compact: `HandlerCreate` is one request** — the `POST` of the type's adt-clients `create()` alone, for every type; no flag, no mode. It no longer validates, locks, writes, checks or activates, sends no service-group read for a service binding and no read-back after a function group's `400`; the object is created inactive with what the create carries. Chain the rest as calls of their own: `HandlerLock`, `HandlerUpdate` with the `lock_handle`, `HandlerUnlock`, `HandlerActivate`. The schema lists only what some type's create sends: `activate`, `fields`, `source_code`, `fixed_values` and the other domain properties, `test_class_source`, `cds_view_name`, a class's `abstract`, a behavior definition's `root_entity` and a behavior implementation's `behavior_definition` are gone from it — their content goes in through `HandlerUpdate` under a lock, the activation through `HandlerActivate`; the schema now names the transport's `transport_type`, `target_system`, `owner` and the binding's `service_name`, `service_version`, `binding_variant`, which the create sends. `UNIT_TEST` and `CDS_UNIT_TEST`, whose create is a chain, are refused before sending: "HandlerCreate does not create <type>: its create is a chain of requests, not one — use CreateUnitTest / CreateCdsUnitTest of the full set". Recorded in batch mode for every other type (a `PACKAGE` over HTTP only). The full sets' `Create<Type>` are unchanged.
- **Breaking for compact: `HandlerUpdate` is one request under the caller's `lock_handle`**, now required — the type's write alone: the `PUT` of the source, of the class include or of the metadata document, and for `SERVICE_BINDING` its publication request; no lock or unlock, check, activation, read before or after the write. PACKAGE, DOMAIN, DATA_ELEMENT and FUNCTION_GROUP take the whole metadata document in `source_code` and send it as given (read it with `HandlerGet` part `metadata`). `activate`, `properties`, `super_package`, `description`, the domain properties (`datatype`, `length`, `decimals`, `conversion_exit`, `lowercase`, `sign_exists`, `value_table`, `fixed_values`) and `behavior_definition` leave its schema; `service_version` joins it. Chain the rest as calls of their own: `HandlerLock`, `HandlerUpdate`, `HandlerUnlock`, `HandlerActivate`. `HandlerLock` and `HandlerUnlock` take `SERVICE_DEFINITION` and `SERVICE_BINDING`; a binding open in an editing session (its LOCK's `403`) is a lock with an empty `lock_handle`, under which `HandlerUpdate` SERVICE_BINDING sends the publication. Over Streamable HTTP `HandlerLock` holds the lock as the pooled instance's state and answers its `state_handle`; `HandlerUpdate` and `HandlerUnlock` are refused, sending nothing, under a lock the instance they reach does not hold, and a request on the handle works on the instance's held connection with its own credential — a renewed token or a new basic pair is the same user, in the same SAP session, the locks kept; the connection is replaced only when SAP ended its session. Recorded in batch mode for every type (a `PACKAGE` over HTTP only). The full sets' `Update<Type>` are unchanged.
- **Breaking for compact: `HandlerDelete` is one request** — the deletion request alone, as adt-clients' `delete()` sends it, for every type it removes: no lock (a lock held on the object is what makes ADT refuse its deletion) and no deletion check, which is `HandlerDeletionCheck` now; the answer is SAP's, as it came. The class includes `LOCAL_TEST_CLASS`, `LOCAL_TYPES`, `LOCAL_DEFINITIONS`, `LOCAL_MACROS` and `UNIT_TEST` (a `DELETE` on an include answers `405`, measured on premise) are written empty by one `PUT` under the caller's `lock_handle`, the class's lock (`HandlerLock` `object_type: CLASS`; over Streamable HTTP with its `state_handle`), with no lock or unlock of their own and no activation. `CDS_UNIT_TEST` deletes its test class. `force_new_connection` leaves its schema (compact locks and writes a package in an ABAP session of its own, so the call's session holds no saved package); `lock_handle` joins it. Chain the rest as calls of their own: `HandlerDeletionCheck`, then `HandlerDelete`; for an include `HandlerLock`, `HandlerDelete`, `HandlerUnlock`, `HandlerActivate`. Recorded in batch mode for every type (an include with its `lock_handle`), and `HandlerDeletionCheck` too. The full sets' `Delete<Type>` are unchanged.
- **Breaking for compact: `HandlerGet` is one request per part** — `part: source` (the default) the source alone, `part: metadata` the metadata document alone, each answered `{ part: "source", source }` / `{ part: "metadata", metadata }` beside the object's name, the class includes too (`GetLocalTestClass`, `GetLocalTypes`, `GetLocalDefinitions`, `GetLocalMacros` of the full binaries answer the same shape; their `test_class_code`, `local_types_code`, `definitions_code`, `macros_code` keys are gone). PACKAGE, DOMAIN, DATA_ELEMENT and FUNCTION_GROUP have no source: `part: source`, and a call with no `part`, is refused before anything is sent, naming the type's parts — read them with `part: metadata`. A FUNCTION_MODULE is read at the group its arguments name: `function_module_name` as `GROUP|MODULE`, or with `function_group_name`; two groups, none, or more than one `|` are refused before sending. `node_structure` of a package (`DEVC/K`) is one request: SAP's blank body (an empty package and a package that does not exist answer alike) is the empty listing with `blank` stating both readings — `HandlerGet` `part: metadata` of the package tells them apart; 18.x read the package itself. `urls` and `contents` are unchanged. Batch mode records `node_structure` of a package too, and no longer lists `source` for the four types without one.
- **Breaking for compact: `HandlerActivate` starts a run and answers its id; `HandlerGet` reads the run.** One object of CLASS, PROGRAM, INTERFACE, FUNCTION_GROUP, TABLE, STRUCTURE, DDL, DOMAIN, DATA_ELEMENT, BEHAVIOR_DEFINITION or METADATA_EXTENSION is activated as before, one request answering the verdict. Such an object is named by `object_type`, by its ADT code in `object_adt_type`, or as a one-entry `objects[]`. Every other call — `objects[]` of several objects or of a type the per-object activation does not map (a function module at its group), an `object_adt_type` of such a code, PACKAGE, SERVICE_DEFINITION, SERVICE_BINDING — is the one `POST /sap/bc/adt/activation/runs`, answered `{ run_id }`: the run was accepted and has no verdict yet; a start SAP answers without a run id (no `Location`) is a failure with `step: "start activation run"`, and nothing more is sent. 18.x then polled the run and read its results, answering `accepted`, `run_status`, `activated` and `messages` — up to six long-polling status reads a second apart, as read from 18.x's code, not measured. `HandlerGet` gains `part: activation_status` (`GET /sap/bc/adt/activation/runs/{run_id}`, answered `{ run_id, part, status, document }`) and `part: activation_results` (`GET /sap/bc/adt/activation/results/{run_id}`, answered `{ run_id, part, messages, document }`), by `run_id`, one request each, SAP's document as it came, on the instance's session and with no `timeout` (refused, like `UNIT_TEST`'s); how often to ask is the caller's. All three are recorded in batch mode. The full sets' `ActivateObjects` is unchanged.
- **Breaking for compact: `HandlerProfileRun` is one run request, under a `profiler_id` or plain.** With `profiler_id` it sends the one `POST /sap/bc/adt/oo/classrun/{name}?profilerId=…` (a program: `/sap/bc/adt/programs/programrun/{name}?profilerId=…`) and answers `{ success, class_name | program_name, output, profile: { profiler_id } }`; without it, the one plain run request, answered without `profile`; an empty `profiler_id` is refused before any request; a failure is the method's error with `step: "run with profiler"` (plain: `"run class"` / `"run program"`). `profiling` and the profiling flags (now `HandlerProfileSchedule`'s) are gone from it, and `trace_id` from its answer. 18.x scheduled the trace and ran under it inside the call, and for a class read the trace feed before and searched it after — up to five reads, 2 s apart, as read from 18.x's code, not measured. The caller schedules (`HandlerProfileSchedule`), runs, and finds the trace with `HandlerProfileList`; see MIGRATION-19.0. Recorded in batch mode.
- **Breaking for compact: a unit-test run's result is read once.** `HandlerUnitTestResult`, `HandlerCdsUnitTestResult` and `HandlerGet` with `object_type: UNIT_TEST` / `CDS_UNIT_TEST` send the one `GET /sap/bc/adt/abapunit/results/{run_id}` and answer `{ success, run_id, run_result }`, the result document SAP answered, parsed (`detail: "raw"`: the document) — whatever SAP answers, a run that has not finished included; a finished run's result carries `executionTime` on each test method; a failure is the method's error with `step: "read unit test result"` (CDS: `"read CDS unit test result"`). Their descriptions say so: "Valid once the status is FINISHED; a finished run's result carries executionTime." 18.x read the status first inside the call — up to five long-polling status reads, back to back, the result only once one said `FINISHED`, as read from 18.x's code, not measured — and answered `finished` (with `run_status` and a `message` when the run had not finished; `HandlerGet` also `run_status` when it had); `finished`, `message` and `HandlerGet`'s `run_status` are gone. The status is the caller's to read, as often as it chooses: `HandlerUnitTestStatus` / `HandlerCdsUnitTestStatus`, one status read, with long polling by default as before. All three are recorded in batch mode; `HandlerGet` with `UNIT_TEST` / `CDS_UNIT_TEST` still takes no `timeout` and runs on the instance's session. The full sets' `GetUnitTestResult`, `GetCdsUnitTestResult`, `GetUnitTest` and `GetCdsUnitTest` are unchanged.
- **Breaking for compact: `HandlerDumpList` reads one page.** It sends the one `GET /sap/bc/adt/runtime/dumps` (`feed_type` `system_messages` / `gateway_errors`: their feeds) with `$top` = `top` (1 to 100; `top` 101 is refused before any request, naming the cap) and `to`, and answers `{ success, feed_type, count, entries, next_to }`, `next_to` the `to` of SAP's next link as it came. A failure is the method's error with `step: "read dumps"` (`"read system messages"`, `"read gateway errors"`). The description says: "The next link's page starts at the boundary second, inclusive: entries of that second may repeat; match them by dump_id." (measured: the feed answers 100 at most, the next page starts at the boundary second and answered 11 entries for `$top` 10). 18.x took a `top` up to 1000 and read the pages inside the call, as read from 18.x's code, not measured; `incomplete_second` is gone. The consumer follows `next_to` as `to` and matches by `dump_id`. Recorded in batch mode. The full set's `RuntimeListFeeds` still reads the pages inside the call.
- **Breaking for compact: the compact debugger is four tools, one request per call.** `HandlerDebugBreakpoints` (ABAP `setBreakpoints`, `syncBreakpoints`, `deleteBreakpoint`, `createWatchpoint`, `listWatchpoints`, `deleteWatchpoint`; AMDP `syncBreakpoints`), `HandlerDebugSession` (ABAP `checkListener`, `listen` for exactly the caller's `hold_seconds`, `stopListener`, `attach`, `detachDebugger` — sent with no debuggee id on the attaching session, which releases the debuggee (measured 2026-10-17: with an id SAP answers `200` and releases nothing) —, `terminateDebuggee`, `terminateDebugger`, `setDebuggerSettings`; AMDP `start`, `getEvents`, `stop`, `deleteDebuggee`), `HandlerDebugStep` (ABAP `stepInto`, `stepOver`, `stepReturn`, `stepContinue`, `stepRunToLine` / `stepJumpToLine` with the line's address, now required, `setStackPosition`; AMDP `stepOver`, `stepContinue`) and `HandlerDebugMaintain` (ABAP `getStack`, `getVariables`, `getChildVariables`, `getMemorySizes`, `createMemorySnapshot`, `setVariableValue`; AMDP `getDataPreview`): `kind` and `operation` pick the one `AbapDebugger` / `AmdpDebugger` method each call sends; a failure is the method's error with the operation's step. `HandlerDebugStart`, `HandlerDebugWait` and `HandlerDebugView` are gone, and `HandlerDebugStep`'s `action` with them. No listener polls in the background, no catch is attached for the caller, a step reads no stack (the step answer carries no position, measured 2026-10-17: read it with `getStack`), and only `HandlerDebugSession` `end` logs off: it takes the `state_handle`, logs off each connection the debug state opened and sends nothing else (measured 2026-10-17: an attached debuggee runs on, the AMDP debug session ends, the user's breakpoints stay set until removed with `deleteBreakpoint` or `stopListener`), and the state and its handle end with it, so a debug state of either kind and any identity can open after it. The full set's debugger tools are unchanged. Migration: one row per old tool.
- **Breaking for the full binaries: one `Get<Type>` per type, with `part`; the `Read<Type>` tools are gone.** A type with a source (class, interface, program, table, structure, DDL, service definition, service binding, behavior definition and implementation, metadata extension, function module, function include) is read by `Get<Type>` with `part: "source" | "metadata"` (default `"source"`): one ADT request per call, the answer carrying only the part asked for, in one shape for every type: `{ part: "source", source }` or `{ part: "metadata", metadata }` beside the name fields (the per-type keys `source_code`, `<type>_data`, `payload`, `package`, `message_class`, `message` are gone; compact `HandlerGet` answers the same). The metadata-only types (domain, data element, function group, package, message class and its message) keep `Get<Type>` without `part` and answer `{ part: "metadata", metadata }`. `GetFunctionModule` reads at the `function_group_name` given, one request (it no longer reads the metadata first to check the group); `GetProgram` reads any program (`ReadProgram`'s `invalid_object_type` refusal is gone); `ReadFunctionInclude` is `GetFunctionInclude`. The `-ro` binaries serve the `Get<Type>` tools, the same tools as `mcp-abap-adt`. Every `Get<Type>` call, both parts, and compact `HandlerGet` `part: source | metadata` of a `FUNCTION_MODULE`, is recorded in batch mode. `ReadVsGetDedupStrategy` is gone; `EmbeddableMcpServer`'s `readOnlyDedupStrategy` defaults to `NoDedupStrategy`. Compact `HandlerGet` `part: metadata` reads the metadata document alone, one request. The note maps every removed `Read<Type>`.
- `DeletePackage` with `force_new_connection` no longer falls back to the current session.
- **The enhancement reads go through adt-clients 32** (`EnhancementType` `enhoxhb | enhoxhh | enhsxsb`, SAP's codes `ENHO/XHB`, `ENHO/XHH`, `ENHS/XSB`, each subtype its own media type). `GetEnhancements` reads a host's elements with `readEnhancementElements` on the class, program, function group or include (an include's read names its main program, from its `contextRef` or `program`; a function group's `SAPL<fg>`), no longer a request of its own. `GetEnhancementSpot` reads with `getEnhancement().readMetadata` under `enhsxsb`'s own `application/vnd.sap.adt.enh.enhs.v2+xml` — the shared `application/vnd.sap.adt.enhancements.v1+xml` it sent answered `406` (measured by adt-clients 32). `GetEnhancementImpl` reads a source code plugin with `getEnhancement().read` (`enhancement_spot: "enhoxhh"`, Accept `text/plain`) and answers `not_found` when SAP answers no source; a BAdI spot (`enhsxsb`) is refused before any request, like a BAdI implementation, and a collection name that is none of these is refused without a request, after the repository search names what the object is when it can. A failed read is the method's error as it is with its step (`read enhancements`, `read enhancement spot`, `read enhancement source`); a `401` ends the call as it came, with no search.
- **Since `@mcp-abap-adt/adt-clients` 33, a credential refused before SAP was asked rejects.** Every member now rejects with connection's `AuthRefusedError` as it came, where it answered `ok: false` with the refusal's words (a credential SAP refused is a failure carrying SAP's `401`). The server ends the call with it as `authentication_failed` wherever it read many objects or held a lock: nothing after it is requested — not the next include of `GetEnhancements` (nor an empty includes list for a refused walk), not the next `SearchSource` object, not the activation after a write's best-effort wait or its unlock; a locked write still tries its unlock, and a credential failure on the write, the unlock or the activation is the answer itself, never a `cleanup` entry or the held-lock wrapper. `GetServiceBindingPreviewUrl` ends on it in its system lookup instead of reporting the lookup failed and reading on.
- **Every catchable end runs the orderly shutdown.** Besides `SIGTERM` and `SIGINT`: `SIGHUP` (the terminal closed, an SSH session dropped; on Windows the console closed), `SIGQUIT`, on Windows `SIGBREAK`; on stdio a broken pipe (`EPIPE`) on stdin or stdout, taken as the client's end of input (exit `0`); an emptied event loop (`beforeExit`). A crash outside a tool (an uncaught exception, an unhandled rejection) now runs the orderly shutdown too — every logoff let finish — and exits `1` (it ran the forced close before); a crash during a shutdown lets it finish. A second signal and `--shutdown-timeout` still force the end. `SIGKILL`, a crash of the runtime and a power loss cannot be handled: their sessions live until SAP's security-session timeout.
- **The orderly end lets every logoff finish.** The process's shutdown (stdio's end of input, a signal), a stdio start that fails after its logon (its exit `1`, and a launch that rejects, which the binary's exit follows) and an instance's terminal close (the HTTP pool's eviction, an SSE close) follow every logoff written — at the end and by any site before — until SAP answered it or its transport failed (`flushGoodbye()`, no timer, the answer not read) before they resolve: SAP ends a security session and its user sessions only once it has received the logoff whole (measured 2026-10-19: logoffs sent right before the process ended left the sessions in SM05 until their timeout). The forced close still stops at the writes, so its sessions keep their runtime files, listed by `ListLeftoverSessions` of the next stdio process.
- **A debug stop deletes the breakpoints before it lets a held debuggee run on, and a debugger's run goes on a stateless session.** The ABAP stop sends the listener's stop — which deletes the breakpoints — first, then releases a held debuggee and any release an earlier stop left owed, so a continue from a breakpoint inside a loop runs to the end instead of stopping there again. When the listener's stop fails and a breakpoint's delete by id fails too, no held debuggee is released: each stays held for the next stop, a failure with its step (`release the debuggee`, `release <what>`) in fixed words. While a debuggee stays held (or owed a release, ABAP and AMDP alike), the run's connection stays open with it — its logoff would end the session held at the breakpoint — and the stop that releases the debuggee closes it after the release; the instance's close and the process's shutdown log it off whatever is held. The program run of `DebugStartListener` / `AmdpDebugStart` opens a stateless connection (measured 2026-10-17: a run on a stateless connection is caught and held as on a stateful one); the listener, the attach, the breakpoints' connection and the AMDP events and commands connections stay stateful, each request on them in its one ABAP session, each logged off by its own `SAP_SESSIONID`.
- **Streamable HTTP: a tool call with an unknown or ended state handle is answered by the pool.** `state is not available`, the same answer for every such handle, before any instance is made — no logon, no system-information read (measured 2026-10-19: such a call made a new instance that logged on and off). A JSON-RPC array holding a tool call with such a handle is answered the same, one answer per request in it with an `id` (`202` and nothing when none has one). A request without a handle, or a protocol request (`initialize`, a list) carrying one, gets a new instance as before.
- **A complete debugger stop ends the debugger batch's kept answers with the state.** `DebugStop`, and an `AmdpDebugStop` that ends the whole debug state, let the answers of the last batch go when a debugger batch gave them, so the state's handle ends with the stop (`state is not available` afterwards, as for an unknown handle); a refused or incomplete stop keeps them, and a communication batch's answers keep their lifetime.
- **An AMDP stop waits for the cancelled debuggee to end before it stops the session.** `AmdpDebugStop` (and `DebugStop`'s AMDP part) cancels a debuggee standing at a break, waits until the event read reports `ON_WARNING`, `ON_EXECUTION_END` or `STOP` and the run that called it has returned, then sends the stop and logs off (measured 2026-10-19: sent while the cancel was under way, the AMDP debugger's ABAP sessions and RFCs stayed until their timeout; sent after it, nothing stayed). No clock of its own, and it holds no other call: a second stop, the debug state's end (dispose, the instance's close, the shutdown) or the stop call's cancellation ends the wait, and the answer then names the debuggee that had not ended. A cancel SAP refuses sends no stop — the stop answers the refusal and the session stays for the next stop — except at the debug state's end.
- **An AMDP stop that SAP accepted logs off every connection of the session, even when the breakpoint clear was refused.** The refused clear is answered with its step as before; the clear is not sent again and nothing is kept open for it (SAP removes a breakpoint left behind on its own). A clear refused before a refused stop still stays for the next stop, with the stop.
- **A credential failure ends a cleanup too, and a `401` SAP answered is one.** The debugger's stop (and a start's cleanup, and the AMDP debugger's) sends no request after the credential was refused — no further breakpoint delete, release or stop: the refusal is the answer as it came with its step, and `not_attempted` names the steps left in fixed words; they stay for the next stop. A start whose reconciling `stopListener` the credential refused ends with it, nothing armed. A `401` on a locked write's unlock, or on `CreateTransportTask`'s task type change, is the call's failure with its step, not a `cleanup` entry. `GetInclude`, `GetObjectNodeFromCache` and the enhancement type search (`GetEnhancementImpl`, `GetEnhancementSpot`) answer a refused credential as the credential failure instead of rewording it or reading on.
- **The read tools that still answered a failure in words answer it in the shape of every other.** `GetInclude` reads through adt-clients (`getInclude`, `analyseException`): SAP's refusal is the method's error as it is, no longer its message as text. `GetTypeInfo`, `GetTransport` and `GetObjectNodeFromCache`, which send a request no client method makes, read its failure as adt-clients reads one — `status`, `adt_type`, T100 `messages`, `raw_body` and the `request` sent — with the step (`read domain` … `read structure`, `read transport request`, `read OBJECT_URI`), no longer SAP's body or the error's message as text; `GetObjectNodeFromCache` fails the call with it instead of answering the node with `"ERROR: …"` as its `object_uri_response`. `GetPackageContents` answers a thrown credential refusal as `authentication_failed` (it was answered in its words) and a throw of its own as `client_threw`, as do `GetIncludesList`, `GetAbapAST` (`step: "parse"`), `GetAbapSemanticAnalysis` (`step: "analyse"`) and `GetAbapSystemSymbols` outside its walk. A throw while `GetAbapSystemSymbols` resolves a symbol is that symbol's `error` (`client_threw` with its step), not `systemInfo.error` text, and a thrown credential failure ends the call. `GetEnhancements`' partial answer after a failed nested walk carries the failure as an entry (`step: "list includes"`). `GetServiceBindingPreviewUrl` carries its system lookup's failure as `system_information_failure` beside the URL (its note says so in fixed words; a `401` there ends the call), no longer its message inside a sentence; a `401` SAP answers to its service URL lookup ends the call with that lookup's error (`step: "read service URL"`) instead of the composed URL answering. A credential failure ends the call before any further request: a `401` SAP answered to one of `GetIncludesList`'s includes (it was listed in `unreadable` and the walk read on), `DescribeByList`'s typed search (it searched again without the type), `GetObjectInfo`'s enrichment search (the tree was read on).
- Every ADT session the server opens ends with a logoff — a request's instance, a pooled one at its state's end, a debugger's, a long read's, a background run's, a lock session's.
- **Every flag row of the YAML configuration refuses a list or a map**: `[true]` (or `{ … }`) was accepted for a boolean option and is now refused at start like any other bad value.
- **The paired reads send their two requests at once**: `GetObjectVersionDiff` sends its two version reads together, neither waiting for the other — the second is sent even when the first fails. The answer is unchanged.
- **An SAP user id a transport tool names is sent in upper case, trimmed**: `CreateTransport` `owner` (compact `HandlerCreate` `TRANSPORT` too) and `CreateTransportTask` `target_user`; `ListTransports` matches its `user` filter in upper case. SAP stores user ids in upper case: a lower-case owner was refused `400` "User … does not exist in the system (or locked)" (measured).
- **The package walks read in ADT batch envelopes, and take several roots.** `GetPackageContents` (and compact `HandlerGet` part `contents`), `GetPackageTree`, `GetObjectsList` and `GetObjectInfo` send each level's independent requests in one envelope (`POST /sap/bc/adt/communication/batch`, inside the one call): per level the root node structures of its packages or nodes, then their type nodes (`GetPackageTree` reads the package metadata with the first; `GetObjectsList` every node of the level; `GetObjectInfo` with `enrich` one search per node in a last envelope). The descriptions in the answer come from each object's metadata, read in one more envelope after the walk (each object's read sent as that type's `Get<Type>` metadata read sends it — the same URL and Accept, a package's `/sap/bc/adt/packages/<name>`; its `adtcore:description`), not from the node structure parts: measured on the system, a node structure part after the first in an envelope can carry another part's `DESCRIPTION`, while metadata reads in one envelope answer as they do alone. An access control (`DCLS/DL`), which has no `Get<Type>` tool, is read as adt-clients reads its metadata (`GET /sap/bc/adt/acm/dcl/sources/<name>?version=active`, Accept `application/vnd.sap.adt.dclSource+xml`). An object whose metadata read fails, or of a type with no metadata read, has no description in the batched answer; otherwise the answer is the sequential version's. Each takes a list beside its single argument, exactly one of them given, read in the same envelopes and answered one entry per root in the order asked, a root's failure (the method's error with its `step`) its own entry: `package_names` (`GetPackageContents`, `GetPackageTree`, `HandlerGet` part `contents`), `objects: [{ parent_type, parent_name }]` (`GetObjectsList`), `objects: [{ object_type, object_name }]` (`GetObjectInfo`); the single arguments stop being required. A credential refusal — a `401` SAP answered to any root's read included — ends the call as it came, and nothing is read after it. A destination whose first envelope is answered `404` has no communication batch: that call and later ones run the tool's sequential reads as before, one root after another.
- **`SearchSource` reads in ADT batch envelopes, answers a cursor; `concurrency` is removed.** Inside the one call: the quickSearch of every package mask, one envelope; each level of the package walk (as the package walks above), one envelope each; the source reads of the scanned objects, up to `max_objects`, in chunks of 300 objects, each chunk's rounds — the main sources and function group structures, then the function groups' includes and function modules — in envelopes of at most 300 reads (fixed, no parameter). The scan targets are ordered by (package, type, name), and the answer carries `total_targets`, the targets of the walk; a new `start_at` (default 0) starts the slice `[start_at, start_at + max_objects)`, and a scan that stops before its last target answers `next_start_at`, to pass as `start_at` to go on. The hits, `no_hits`, `failures` and `truncated` flags are the sequential version's. `time_budget_ms` is checked before every envelope: once it has passed nothing further is sent, and the answer holds whole objects only — those of the chunks read to the end — with `truncated.by_timeout` and `next_start_at` at the first object not answered (`start_at` itself when none was); a deadline during the package walk answers `next_start_at: start_at` and no `total_targets`, the targets never having been enumerated. After a cut, `scanned.objects` and `scanned.sources` count only the objects answered. When `next_start_at` equals `start_at`, `time_budget_ms` passed before the first object was answered: raise `time_budget_ms` or lower `max_objects`. Before, a deadline answered the objects read part-way. The sequential version answers whole objects too: those finished before the first one the deadline cut. Closes #89. A credential refusal — a `401` SAP answered to any read included — ends the call as it came, and nothing is read after it. `concurrency` (parallel source fetches) leaves the schema: an envelope carries a phase's reads at once. A destination with no communication batch runs the sequential reads as before (eight fetches at a time over HTTP, one over RFC).
- **`SearchSource` is available on cloud systems too.** It was declared for on premise only, on the grounds that cloud has no indexed source search; it never used one: it walks the packages and reads the sources, and both answer on an SAP BTP ABAP trial (measured 2026-10-21). ADT's own text search (`/sap/bc/adt/repository/informationsystem/textsearch`) answers "Source Search is not supported" on both the on-premise test system and the trial, so `SearchSource` does not call it.
- **The include, structure and enhancement trees read in ADT batch envelopes, and take several objects.** One envelope per phase, inside the one call, one level at a time: `GetIncludesList` — every object's first read (a program's or include's source, a function group's node structure, then its includes node), then per depth up to 20 the source of every include first reached there; `GetStructuresList` — per level of the tree the structure source of every node, then the table source of the nodes not found as structures, and with `include_extensions` the where-used scope pair (structure, table) of every node read, the scoped where-used of every scope that answered, and the source of every append candidate; `GetEnhancements` — the type probes (class, then program, then include, one per phase), the enhancements of every object with `include_nested` beside its root node structure, the includes node, the metadata of every include up to `max_includes`, then their enhancements. Each name is read once for the call; the trees, the `cyclic` and `duplicate` marks, `unreadable`, `appends_unavailable`, `append_candidates_unread` and `includes_unread` are the sequential version's. A phase can carry a read the sequential version does not send: the table where-used beside an answered structure where-used, the root node structure beside enhancements that fail, an include the depth-first walk does not expand. A call that is one request — a class's includes, a named object's enhancements without `include_nested` — sends it as before. Each takes a list beside its single argument, exactly one of them given, read in the same envelopes and answered one entry per object in the order asked, a failed one `{ object_name, object_type, error }` (`{ structure_name, error }`): `objects: [{ object_name, object_type }]` (`GetIncludesList`, `GetEnhancements`), `structure_names` (`GetStructuresList`); the single arguments stop being required. A credential refusal — a `401` SAP answered included — ends the call as it came, and nothing is read after it; on such an extra read too (on the extra table where-used, only a refusal the connection throws). A destination with no communication batch runs the sequential reads as before, one object after another.
- **`ListTransports`, `DescribeByList` and `GetAbapSystemSymbols` read in ADT batch envelopes.** One envelope per phase, inside the one call: `ListTransports` — the search configurations, then the search of every saved configuration (up to 5); `DescribeByList` — the quickSearch of every object, then the quickSearch without its type of every object whose first answer was empty or failed; `GetAbapSystemSymbols` — the source of every class and interface symbol found in the code, in one envelope. The answers are the sequential version's. A phase can carry a read the sequential version does not send: `ListTransports` sends every configuration's search where the sequential version stops at the first that fails, and the first failed one in the order of the configurations is the answer, as before; `DescribeByList` and `GetAbapSystemSymbols` read every object or symbol of the phase beside one whose read is refused for the credential. A credential refusal — a `401` SAP answered included — ends the call as it came, the first in the order of the objects or symbols, and nothing is read after it (`DescribeByList` sends no typeless search). A destination with no communication batch runs the sequential reads as before, one request after another.
- **`GetWhereUsed` and `RuntimeListFeeds` read in ADT batch envelopes, and take several objects or feeds.** `GetWhereUsed` with a type filter sends two envelopes for any number of objects: the where-used scope of every object, then the scoped where-used request of every object whose scope answered (and, with `enable_only_types`, offers every type asked). Each scope is read once, where the sequential version reads it twice with `enable_only_types` (once to check the types, once to search). Without a filter, several objects are one envelope; one object without a filter is its one request, sent as before (compact `HandlerWhereUsed` too). `RuntimeListFeeds` reads the paged feeds (`dumps`, `system_messages`, `gateway_errors`) in rounds, one envelope each: the first page of every feed, then the next page of every feed still paging; `descriptors` and `variants` alone are their one request, sent as before (compact `HandlerDumpList` still reads one page per call). The answers are the sequential version's, with one exception measured on premise (2026-10-18): in a where-used answer without a type filter, the `usage_information` of a few references (Web Dynpro and BSP objects) depends on the requests the ABAP session ran before — over RFC two identical requests sent one after the other answer it differently, and over HTTP a request's part in an envelope answers it differently from the request sent alone; every other field is the same. Each takes a list beside its single argument, exactly one of them given, read in the same envelopes and answered one entry per object or feed in the order asked, a failed one `{ object_name, object_type, error }` (`{ feed_type, error }`): `objects: [{ object_name, object_type }]` (`GetWhereUsed`, the type filters applying to every object; `object_name` / `object_type` stop being required), `feed_types` (`RuntimeListFeeds`, the filters applying to every feed). A list is recorded in batch mode by neither tool. A phase can carry a read the sequential version does not send: every object's or feed's read of the envelope beside one refused for the credential. A credential refusal — a `401` SAP answered included — ends the call as it came, the first in the order of the objects or feeds, and nothing is read after it; a refusal the connection throws to the scope read that checks `enable_only_types` is thrown, as the sequential version throws it. A destination with no communication batch runs the sequential reads as before, one object or feed after another.
- **A read in an envelope that fails as a whole names the envelope's request.** In the tools above that read in ADT batch envelopes, every read of an envelope SAP answers with a failure as a whole is that failure, and its `request` is the envelope's own (`POST /sap/bc/adt/communication/batch`) where the sequential version names the read's own request; the rest of the failure is the sequential version's.
- **The server sends the request header pairs, and corrects a `406` / `415` once.** Every call of an adt-clients member that takes a header pair goes with the server's pair: one default per member and object type — the pair adt-clients 35 sent, completed where it sent one header or none and corrected where SAP refuses it (the enhancement's `check`) (`src/lib/adtHeaders/defaultPairs.ts`) — or the pair corrected for the system. A request SAP answers `406` naming the types it serves is sent once more with them as the `Accept`, one answered `415` naming a type once more with it as the `Content-Type`; the corrected pair is kept in memory for the system the destination points at and that member — not for the credentials: two destinations to the same system share it — and sent from then on, until a later `406` / `415` corrects it again. A `406` / `415` naming nothing, or what was sent, is the call's answer; the second request's answer is the call's answer. In the tools that read in ADT batch envelopes, right after a phase's envelope answers, the requests SAP answered `406` / `415` go in one more envelope — only those, each sent again by its member with the corrected pair; one round. A read without a header pair (a search, a source or metadata read) is sent as it is and its `406` is its answer: `DescribeByList` answers an object whose typed search is refused `406` with that search's error and sends no typeless search for it. `BatchEnd` is unchanged: a recorded call's `406` / `415` is its answer. The correction is the server's, around the member calls, so it applies on any connection — an embedder's injected one included. An embedder shares the corrected pairs between its instances with `adtHeaderPairs: new AdtHeaderPairs()` (`@mcp-abap-adt/lib/embeddable`); without it each instance keeps its own. Anything an embedder did with adt-clients' `enableAcceptCorrection` is gone with it.

### Fixed

- **`SearchSource` reads only the sources of a function group, each once.** It read every `FUGR/*` node of the group's object structure as an include: a screen answered `500` (`SADT_RESOURCE` 028) and ended the group as a failure, a GUI status or title answered `404`, and an include was read and scanned once for every field, module or class listed inside it. The structure is now read through an `objectStructure` strategy, and a node is read only when its `objecturi` names a function module (`/fmodules/`) or an include (`/includes/`); a node without one is read by its type, `FUGR/FF` or `FUGR/I`.
- **A check runs on the active version unless `version` is `inactive`** (#181). `CheckProgram`, `CheckFunctionGroup`, `CheckInterface`, `CheckBehaviorDefinition`, `CheckDomain`, `CheckDataElement`, `CheckDdl`, `CheckStructure`, `CheckTable` and `CheckPackage` (high and low tiers; `CheckObject` for the same types) passed no status, and adt-clients reads a missing status as `inactive`, so a sound object with no inactive version reported syntax errors that were not there. `CheckTable`'s `new` still checks the inactive version.
- **`ReadTransportObjects` on a request answers each task entry once, with its `task` number** (compact `HandlerGet` `TRANSPORT` too). A request's document also carries `tm:all_objects`, the request's aggregate list, and it was collected beside the tasks' entries, so every object came twice (measured: 684 rows for 342 entries). A task read is unchanged.
- **stdio logs on again after SAP ended its session** (#295). In 18.1.0 the connection the start made was reused after a `SESSION_REPLACED`, so every later call answered `NOT_CONNECTED`. Now the call that meets the replaced session still answers `SESSION_REPLACED` (nothing is retried); the next call ends the spent connection, logs on again and runs on the new session. The session SAP opened for the call that met the replacement is logged off at once (connection 18.0.1), so no session of the spent connection stays in SM05 until its idle timeout.

### Measured

- Live measurements of 19.0.0 (2026-10-15; on premise BASIS 816 and an SAP BTP ABAP trial; Linux, Node.js 26.7.0; SNC on Windows): every transport and binary kind answered with basic, a token and SNC; a token refused by the system was renewed with the refresh token and written back; a logoff released the locks on a shutdown and on an SSE stream close; a long read's `timeout` left the instance's session and its lock in place; the stdio start took up its leftover session. A shutdown during the start's browser login hung and is fixed (exit `1`, the callback port freed). Details: [`docs/development/tests/TESTING_AUTH.md`](docs/development/tests/TESTING_AUTH.md#live-measurements-of-1900-2026-10-15).

## [18.1.0] - 2026-10-12

Two transport organizer actions on `@mcp-abap-adt/adt-clients` 30.

### Added

- `SortAndCompressTransportTask` (`transport_number`, the task): the organizer's *Sort and compress* — sorts a task's object list and merges its duplicate entries. A task holding the same entry twice refuses `RemoveTransportObject` with `SCTS_ADT_MSG 009` (long text TR292) until it has run. Measured on premise (BASIS 816, 2026-10-12): `200` with an empty body; a task of 161 entries with four held twice re-read as 157.
- `MoveTransportObjects` (`transport_number`, the source task; `target_number`; `objects`, at least one, each `object_name`, `object_type`, `position` in the source and an optional `pgmid`): the organizer's *Move Objects*. Measured on premise (same day): one and two entries per call answered `200` echoing them, and both tasks read back with them moved.
- Neither answer is evidence of the change, so neither says `success` (as `RemoveTransportObject`): the terse answer is `accepted: true`, what was asked, and `confirm_with` naming `ReadTransportObjects` on the task — both tasks for a move. A missing argument or an empty `objects` is refused in fixed words naming the field before anything is sent. Both run under the critical section the other transport object writes have. 159 high-level tools.

### Changed

- `@mcp-abap-adt/adt-clients` `^30.0.0`, `@mcp-abap-adt/adt-strategies` `^0.10.2`, `@mcp-abap-adt/interfaces-adt` `^15.3.0` (root and `compact-modify`). adt-clients 30's two new result slots, `sortedAndCompressed` and `movedObjects`, are read `statusOnly` and `structured`. `@mcp-abap-adt/core`, `@mcp-abap-adt/compact` and the two compact halves require `@mcp-abap-adt/lib` `^18.1.0`.

## [18.0.0] - 2026-10-12

The debugger on `@mcp-abap-adt/adt-clients` 29 (`interfaces-adt` 15, `adt-strategies` 0.10): another user's runs, terminal mode, leaving a debuggee running, the debugger settings — and breakpoints armed as one set. Migration: [`docs/MIGRATION-18.0.md`](docs/MIGRATION-18.0.md).

### Added

- `DebugStartListener` and `DebugTakeOverListener` (compact `HandlerDebugStart`, `kind: abap`) take `request_user` (whose requests are caught; needs the debug authorization on that user), `debugging_mode` (`user` | `terminal`) and `settings` (applied after each attach). Terminal mode catches the requests that carry the session's terminal id and IDE id; the run the server starts carries them in its `SAP-PASSPORT`, so it needs no configured id (measured on premise, 2026-10-12). The start answers the identity in force.
- `DebugStep` (compact `HandlerDebugStep`): `detach` and `release_debugger`, ABAP only — the program runs on, the session listens on.
- `DebugSetSettings`: the debugger settings at the current stop; answers the settings in force. 30 debugger tools.
- `SAP_DEBUG_BREAKPOINT_CONFLICT` (`replace` | `refuse-if-held`): whether a take-over and every later breakpoint change first ask if another debugger listens for the user. The header `x-sap-debug-breakpoint-conflict`, a destination's `.env`, the environment, `createDebuggerInstance`'s `breakpointConflict`.

### Fixed

- A second `DebugSetBreakpoints` removed the breakpoints of the first, and an ambiguous refusal re-asked with `validationOnly` removed the whole set: the system replaces the key's set on every request (measured on premise (2026-10-11), BASIS 816). The session sends its whole set every time, each breakpoint tagged with a `clientId` the system echoes, and pairs the answer rows by that tag without re-asking.
- A refuse start (`DebugStartListener`, compact without `take_over`) meeting another IDE's listener of the same SAP user replaced that IDE's breakpoints before its listen was refused `409`: the user-mode set is the SAP user's with the request user, whatever the IDE id (measured on premise, 2026-10-12). It now asks the system first (`checkListener`) and is refused before anything is changed; every later `DebugSetBreakpoints` of that session asks the same way. The check is not atomic; the remaining race is documented.

- `CreateFunctionGroupUnitTest` and `UpdateFunctionGroupUnitTest` left the group's main program inactive, so ABAP Unit found no test class and answered an empty run result. Writing the test include regenerates `SAPL<group>` with the `INCLUDE` added; the group was then activated alone with the pre-audit, which is answered `200` with the inactive list instead of an activation, and that passed as a success (measured on premise, BASIS 816, 2026-10-12). The include, the group and its main program are now activated in one run without the pre-audit, and a refused or unfinished run is a failure.

### Changed

- **`CreateFunctionGroupUnitTest` / `UpdateFunctionGroupUnitTest` with `detail: full`** answer the activation run (`run_id`, `status`) instead of the parsed activation checklist; `detail: raw` carries the run's results document. `terse` is unchanged.
- **`DebugStartListener` and `DebugTakeOverListener` require `breakpoints`, at least one**; a start without them is refused by the schema, and by the session before anything is sent.
- The breakpoints answer is the whole set: `placed`, `refused` (this call's, each with its definition), `lost`, `unexpected`. A delete by an id the session does not hold is refused before the wire.
- A condition on a non-line breakpoint is refused, naming it.
- `DebugStop` stops the listener first, which deletes the key's breakpoints, and deletes by id only when that fails; a start that failed after a change does the same. While the listener's open poll has not answered, the stop sends one more stop, which narrows a race of the system's without closing it (documented in `DEBUGGER.md`). The identity and the settings stay until a stop undid everything, and a new start is refused until then — except when the system refuses the listener's stop for the user (`403` `notAuthorized`, `404` `invalidUser`): the breakpoints are let go, not deleted, the stop answers a note naming those left on the system, and the session ends when nothing else failed.
- A listener conflict (`409`) names the holder: the system's conflict text and the IDE user.
- `@mcp-abap-adt/adt-clients` `^29.1.0`, `@mcp-abap-adt/adt-strategies` `^0.10.1`, `@mcp-abap-adt/interfaces-adt` `^15.1.0` (the breakpoint types lose `skipCount` and gain `clientId`; a run takes the debuggee's ids); `@mcp-abap-adt/compact-modify` declares `interfaces-adt`, which it imports. `@mcp-abap-adt/core`, `@mcp-abap-adt/compact` and the two compact halves require `@mcp-abap-adt/lib` `^18.0.0`.
- `DEBUGGER.md`: another user, terminal mode, the breakpoint set and its key, leaving a debuggee running, the settings, what ADT cannot do.

## [17.2.2] - 2026-10-11

### Changed

- **A terse stop keeps up to 50 frames, not 5** — the ABAP stop (`DebugWait`,
  the step answers, compact's `HandlerDebugWait`) and an AMDP break alike. Real
  stacks run to some 20–25 frames, and five cut most of an ordinary one. A
  deeper stack is cut at 50 from the top, and `stack_depth` then gives the full
  depth, so a model knows to ask for `detail: full`.
- **The AMDP stack under `terse` keeps no lines for a caller not compiled for
  debugging.** Measured on premise with nested procedures: the system sends the
  innermost frame first (so the frames kept are the top ones), and for a caller
  not compiled for debugging it answers the method's first line and native line
  `0` rather than where the call stands. Such a frame now answers its procedure
  and object with `not_debug_compiled`, without `line` or `native_line`. `full`
  and `raw` are unchanged.
- **Measured: a catch during a stop.** An attach after the listener was stopped
  still succeeds, so `DebugStop` releases such a debuggee as it does; a caught
  debuggee nobody attaches is held about 30 seconds and then runs on.
  `DEBUGGER.md` says so.

## [17.2.1] - 2026-10-11

### Changed

- **Memory sizes under `terse`** (`DebugGetMemorySizes`, and `HandlerDebugView`
  with `what: memory` in compact) answer three numbers in bytes —
  `abap_objects_used`, `internal_used`, `internal_peak_used` — instead of the
  parsed document; `full` is the parsed document and `raw` SAP's, as before. The
  library reads the whole document as `readMemorySizes` (numbers, named after its
  elements) and projects it with `terseMemorySizes`.
- **An AMDP break carries its call stack.** `AmdpEvent.stack` reads the frames
  of an `ON_BREAK` (procedure, ABAP position and line, schema and native line,
  whether the frame is compiled for debugging); the terse event of
  `AmdpDebugWait` and compact's `HandlerDebugWait` keeps the first five, in the
  order the system sends them, as
  `procedure`, `address` and `native_line`, marking a frame not compiled for
  debugging.
- `@mcp-abap-adt/core` and `@mcp-abap-adt/compact` require
  `@mcp-abap-adt/lib` `^17.2.1`.

## [17.2.0] - 2026-10-11

The debugger: ABAP and AMDP debugging as an opt-in tool set, a debug session that
lives between tool calls on every transport, and the instance state that holds it.
Five schemas now refuse values their handlers used to bend (see Changed).

### Added

- **The `debug` set** (`--exposition=…,debug`; opt-in, never part of the default,
  because a breakpoint catches every request of the connected SAP user), 29 tools:
  - ABAP: `DebugStartListener` and `DebugTakeOverListener` (arm breakpoints, listen,
    attach the first program caught, optionally run a class or report in the
    background; refuse, or displace, another debugger of the same user),
    `DebugWait`, `DebugSetBreakpoints`, `DebugDeleteBreakpoint`,
    `DebugListBreakpoints`, `DebugGetStack`, `DebugSetStackPosition`,
    `DebugGetVariables`, `DebugSetVariable`, `DebugStep`, `DebugStepToLine`,
    `DebugTerminate`, `DebugCreateWatchpoint`, `DebugListWatchpoints`,
    `DebugDeleteWatchpoint`, `DebugGetMemorySizes`, `DebugCreateMemorySnapshot`,
    `DebugStop`;
  - AMDP: `AmdpDebugStart` (a background run starts once the system confirmed the
    breakpoints), `AmdpDebugSetBreakpoints`, `AmdpDebugWait`, `AmdpDebugStep`,
    `AmdpDebugGetTable`, `AmdpDebugCancel`, `AmdpDebugStop` (releases a suspended
    debuggee first);
  - memory snapshots: `MemorySnapshotList`, `MemorySnapshotGet`,
    `MemorySnapshotDelta` (need the memory snapshot authorization; the list is
    empty without it).

  It debugs what it starts itself, in the system's user mode; terminal debugging,
  other users' requests and attaching to a process it did not start are not
  offered. Every answer takes `detail` (`terse`, `full`, `raw`). See
  `docs/user-guide/DEBUGGER.md`.
- **A debug session is named by a `state_handle`** (128 random bits) that the
  starting tool answers and every other session tool takes; an unknown handle and an
  ended session's get the same answer, `state is not available`. The handle is a
  bearer secret: keeping it safe is the deployer's (`SECURITY.md`, new). The state
  lives in the server instance: stdio keeps it in the process, SSE in its session,
  and Streamable HTTP in a pool of instances that routes each `tools/call` by its
  `state_handle` (one request at a time per instance; a batch carrying a handle is
  refused). Every host stops what an instance holds before letting it go.
- **The idle bound on held state**: `--state-idle-minutes`, env
  `MCP_STATE_IDLE_MINUTES`, YAML `state-idle-minutes` — default 30, at least 30, at
  most 35791. Held state ends after that many minutes without a tool call on its
  instance; a call in flight pauses it, a listener's own re-poll does not count. The
  end is a complete stop, logged on stderr without the handle.
- **The debugger's SAP ids** can be stated: headers `x-sap-debug-terminal-id` and
  `x-sap-debug-ide-id`, `SAP_DEBUG_TERMINAL_ID` and `SAP_DEBUG_IDE_ID` in the
  destination's `.env` or the environment; otherwise random per instance. The
  system keys its listener conflict by the IDE id, so sharing one is a deliberate
  choice; with stated ids, a restarted server's first start ends the listener its
  predecessor left.
- **Library** (`@mcp-abap-adt/lib`): subpaths `./debugger` (the debug sessions,
  their readings and schemas) and `./state` (`InstanceState`, the idle bound);
  `DebugHandlersGroup`, `defineTool` and the `ArgsOf` type from `./handlers`;
  `HandlerExporter` option `includeDebug` (default `false`); `EmbeddableMcpServer`
  options `stateIdleMinutes` and `stateLogger` (default: the logger passed, else
  stderr), and its `state`, `stateHandle`, `holdsState()`, `dispose()`,
  `shutdownState()` and `idle()`; `requestContextFromHeaders` reads the two debug
  headers; `readStateIdleMinutes` and its names from `./config`.
- **Compact**: `--exposition=ro,debug` or `rw,debug` adds four verbs —
  `HandlerDebugStart` (`kind: abap|amdp`, `take_over`, `run`), `HandlerDebugWait`,
  `HandlerDebugView`, `HandlerDebugStep` (`stop` ends the session) — 29 tools in all.
  `debug` alone is refused.
- `docs/user-guide/DEBUGGER.md`; the generated tool reference has a Debug group.

### Changed

- **Tool arguments are checked at any depth, with their ranges.** The JSON schema
  of a tool becomes one zod schema recursively — nested objects and arrays included —
  with `integer` as a whole number, and `minimum` and `minItems` enforced. What that
  changes for callers:
  - **a fraction is refused where an integer is declared** on five tools, whose
    handlers used to truncate it: `RunATC` (`max_findings`), `RuntimeRunClass` and
    `RuntimeRunClassWithProfiling` (`max_trace_attempts`, `trace_retry_delay_ms`),
    `GetObjectInfo` (`maxDepth`), `GetPackageTree` (`max_depth`);
  - **`RuntimeRunClass` and `RuntimeRunClassWithProfiling` refuse an out-of-range
    `max_trace_attempts` (under 1) or `trace_retry_delay_ms` (under 0)**, which their
    handlers silently replaced with the defaults; the schema always declared these
    minimums;
  - **nested values are validated**: `GetVirtualFoldersLow`'s
    `preselection[].values` must be an array of strings, as its handler already
    assumed.
- **Versions**: `@mcp-abap-adt/core` and the three compact packages require
  `@mcp-abap-adt/lib` `^17.2.0`, and `@mcp-abap-adt/compact` requires
  `@mcp-abap-adt/core` `^17.2.0` — the releases that ship `lib/debugger` and
  `lib/state`.
- **On `@mcp-abap-adt/adt-clients` 27.0.0** (with `adt-strategies` 0.8.1,
  `interfaces-adt` 13.2.0 and `interfaces-adt-connection` 2.0.0). Every factory
  of the client now answers a contract; what that changed here:
  - **`CreateServiceBinding`'s last step reads the service group.** It called
    `generateServiceBinding`, which sent that very read and generated nothing;
    27 removed the name. The step stays — after an activation, a binding whose
    service group cannot be read is reported as the refusal it is — and the
    `activate` parameter now says what it does: activate, then read the group.
  - **A class and a behavior implementation create carry no responsible
    person** (adt-clients 26.0.1): SAP stores that attribute on them as the
    creator. The responsible person still travels on every other create; the
    system-context tests now drive a message class, and pin that a class
    create sends none and is not refused.
  - The result-set table gives the new slots (ATC check variants, the ABAP and
    AMDP debuggers, memory snapshots) a reading.

## [17.1.0] - 2026-10-06

A personal portable build of both servers; no change to what the servers do.

### Added

- **A personal portable build**: one executable per server (`mcp-abap-adt`, `mcp-abap-adt-compact`) and platform
  (Windows x64 and macOS arm64: HTTP, RFC, SNC; Linux x64: HTTP, RFC) — Node.js 24 inside as a single executable
  application, the builder's SAP NW RFC SDK and the RFC module beside it in `nwrfcsdk/lib`. Unpack and run: no
  Node.js, npm, compiler or `SAPNWRFC_HOME` on the machine. Built from this repository for the platform it runs on with
  `npm run portable:build`, `portable:build:full` or `portable:build:compact`, from the published packages of the
  version; checked with `npm run portable:smoke`. It carries the SDK, so it is never published or handed on. Verified on
  Linux in a clean container, on Windows 11 with SNC and on macOS arm64 (SNC not verified there). See
  `docs/installation/PORTABLE.md`. The build needs only the repository's production dependencies
  (`npm ci --omit=dev --ignore-scripts`): it installs esbuild and postject, at the versions the repository
  declares, into its own cache.
- **`@mcp-abap-adt/sap-rfc-lite` 0.2.2**, picked up by the existing `^0.2.1` range, builds the RFC module on a
  current macOS (its minimum was 10.15, which current Xcode's libc++ refuses) and under `FORCE_COLOR` (its
  `binding.gyp` read the N-API version through `node -p`, which colours numbers). The portable build still runs its
  nested `npm install` with colour off.

### Removed

- **`@mcp-abap-adt/core` no longer declares `dotenv`.** The server never imports it; `.env` files are
  read by `@mcp-abap-adt/lib`, which keeps its own dependency, so an install of core carries `dotenv`
  once, through lib.

## [17.0.1] - 2026-10-05

Documentation and release metadata; no change to what the servers do.

### Changed

- **The registry and Glama metadata is part of a release.** `releaseMetadata.test.ts` fails until
  `server.json`, `server-compact.json` and the Glama image (`docker/Dockerfile.inspect`) name the version
  the manifests carry, the registry entries name their package and `mcpName`, their descriptions stay
  within the MCP Registry's 100 characters, and every sibling range is on the current major. The Glama
  image is pinned to the release of `@mcp-abap-adt/core` (it installed `latest`). `glama.json` names the variants.
  `docs/deployment/RELEASE.md` makes these a step of the release PR and gives `mcp-publisher` one command
  per registry entry.
- **The compact tool counts are the ones the server lists**: 25 tools, 16 that change nothing
  (`@mcp-abap-adt/compact-readonly`, `--exposition=ro`) and 9 that write (`compact-modify`). The READMEs and
  the package description said 22 and 13; the generated tool page takes its count from the tool list.

## [17.0.0] - 2026-10-05

The dependency update to `@mcp-abap-adt/adt-clients` 25 and `@mcp-abap-adt/connection` 11, which verifies the
HTTPS certificate of the SAP system. The installation documentation is rebuilt around the variants — the full
or the compact server, over HTTP, RFC or SNC — and the Docker image installs the published server from npm.
All five packages (`lib`, `core`, `compact`, `compact-readonly`, `compact-modify`) are 17.0.0.

Migration: [`docs/MIGRATION-17.0.md`](docs/MIGRATION-17.0.md).

### Breaking

- **The HTTPS server certificate is verified** (`@mcp-abap-adt/connection` 11). Up to 16.0.x the server
  accepted any certificate unless `TLS_REJECT_UNAUTHORIZED` or `NODE_TLS_REJECT_UNAUTHORIZED` was `1`; a
  system with a self-signed or company-CA certificate is now refused at its first request. Trust the CA
  with `NODE_EXTRA_CA_CERTS`, or opt out with `TLS_REJECT_UNAUTHORIZED=0` — both in the process
  environment: a destination's `.env` is not copied into it, so a line there is not read (it was not
  on 16.x either). RFC, SNC and plain `http://` are unaffected.
- **`CreateMessageClass` and `CreateProgramUnitTest` need a responsible person**, like every other create
  since 16.0.0. `@mcp-abap-adt/adt-clients` 25.0.1 sends `adtcore:responsible` from the system context for
  a message class and for an include, where 24.x sent none and the system filled its own default; with
  no responsible found (SNC or a token you hold, no `SAP_RESPONSIBLE`) both are now refused with
  `system_context_missing` before the create is sent.

### Changed

- **`@mcp-abap-adt/adt-clients` `~25.0.1`** (was `~24.1.0`; still pinned to a minor, for the same
  reason), **`@mcp-abap-adt/adt-strategies` `^0.7.0`** and **`@mcp-abap-adt/interfaces-adt` `^12.0.1`**,
  which move together — one copy of the contract in the tree. From adt-clients 25: `getVersions()` reaches
  the history of DDL sources, access controls, function includes and table types (it asked an address
  SAP answers `404`); a namespaced enhancement is no longer encoded twice; a function module reference
  without its group is refused by the client too, before any request. `RunATC` takes the same seven
  object types: interfaces-adt 12's program and include kinds are not offered by the tool yet.
- **`@mcp-abap-adt/auth-broker` `^4.1.0`, `auth-providers` `^5.4.0`, `auth-stores` `^3.3.0`,
  `interfaces-auth` `^3.2.0`, `interfaces-auth-broker` `^1.2.0`.** Nothing the server serves changes. A
  malformed service key file no longer puts its bytes — a client secret, a private key — into the
  thrown error and the log (Node's `JSON.parse` quotes its input); a log line about a failed SNC library
  lookup or a failed probe carries fixed words instead of the error's message. The x509 service keys
  these releases add are not served yet.
- `@mcp-abap-adt/interfaces-adt-connection` `^1.0.1`, `interfaces-network` `^2.0.1`, `interfaces-utils`
  `^1.1.1` (built from the registry, contract unchanged); `@modelcontextprotocol/sdk` `^1.32.0`,
  `dotenv` `^18.0.5`, `fast-xml-parser` `^5.11.2`, `pino` `^10.4.0`, `pino-pretty` `^13.2.0`; dev:
  `@biomejs/biome` `^2.5.15`, `@modelcontextprotocol/inspector` `^2.9.0`, `@types/node` `^22.20.5`.
  TypeScript stays on 6.x and `@types/node` on 22, as SAP's toolchain does.

### Documentation

- **Installation variants, in one place**: `docs/installation/INSTALLATION.md` opens with the full
  (`@mcp-abap-adt/core`) and the compact (`@mcp-abap-adt/compact`) server, and with what HTTP, RFC and
  SNC each need on the machine; the README, the platform guides, the compact READMEs and the package
  descriptions point at it.
- **RFC: the SDK, a C++ toolchain and `SAPNWRFC_HOME` come before `npm install`.** `@mcp-abap-adt/sap-rfc-lite`
  ships no prebuilt binary and is compiled during the install; when it cannot be, npm leaves the optional
  dependency out and reports success, and the server refuses only the first RFC call. Measured
  2026-10-05 on clean installs from the registry. `RFC_SETUP.md` now gives the toolchain per platform,
  the check (`npm ls -g @mcp-abap-adt/sap-rfc-lite`), the runtime `PATH` on Windows, `SAP_SYSNR` for a
  port that does not say the system number, how the SNC library is found, and a troubleshooting entry
  per failure. It installed `sap-rfc-lite` locally for a global server and checked it with a `require`
  that resolves from the working directory; both are gone.
- The platform guides no longer put `TLS_REJECT_UNAUTHORIZED=0` in their sample `.env` (it was never
  read from there), no longer install from a `.tgz` or through git submodules, and no longer advise
  `--no-optional`. The README's development commands (`npm start`, `npm run start:http`) named scripts
  that do not exist; running a build from a checkout is described instead.
- **Client configuration examples** (`docs/installation/examples/`, the Cline and client guides) use
  `--env-path` for a path (`--env` takes a sessions-store name), and cover the variants: full and compact
  server, RFC/SNC with the process-level `env` block, a company CA. Checkout-based configs
  (`dist/index.js`, `bin/mcp-abap-adt.js`) and duplicate npx variants are gone; the HTTP and SSE examples
  carry their paths (`/mcp/stream/http`, `/sse`).
- **Docker and release docs** match the files: the image has no RFC SDK, so RFC and SNC are not
  available in it; `NODE_EXTRA_CA_CERTS` / `TLS_REJECT_UNAUTHORIZED` are container environment; npm
  publishing is `npm run release:publish` of the five packages in dependency order; `MCP_REGISTRY.md`
  covers `server.json` and `server-compact.json`.

### Fixed

- **`@mcp-abap-adt/compact` can be registered in the MCP Registry**: it had no `mcpName`, and
  `server-compact.json` still named 14.0.1 with a description over the registry's 100 characters.
- `server.json` / `server-compact.json` described a `.env` in the working directory as a fallback; nothing
  has been read from there since 16.0.0.
- **The Docker image starts again, and installs the server from npm.** `docker/Dockerfile` built only
  the library (`build:fast`) and ran `dist/server/launcher.js`, which no build produces, so
  `docker-compose.yml` and `docker-compose.headerless.yml` could not start. Nothing is built now: stage 1
  installs the published `@mcp-abap-adt/core` and `@mcp-abap-adt/compact` with `npm install -g` into
  their own prefix (build argument `MCP_ABAP_ADT_VERSION`, default `latest`), stage 2 copies that
  installation into a clean runtime image and runs `mcp-abap-adt` as the `node` user. The Node inspector
  is no longer open on `0.0.0.0:9229` by default. The build context is `docker/`, and its
  `.dockerignore` sends only the Dockerfiles — never `service-keys/`, `sessions/` or a `.env`.
  `Dockerfile.inspect` installs the published `core` behind a pinned `mcp-proxy` instead of building a
  fixed commit from 2025. `Dockerfile.package` and `docker-compose.package.yml`, a second way to the same
  npm package, are removed. Built and run on 2026-10-05: HTTP `initialize` and the tool list answer,
  the health check reports healthy.
- **`npm run docker:*` and `npm run smoke:mcp:*` run from the repository root.** They were declared in
  `server/package.json` with paths relative to `server/`, where neither `docker/` nor `tools/` is; so were
  `start`, `start:http`, `start:sse`, `dev`, `dev:http`, `dev:sse` and `kill-ports`, which ran a checkout
  that cannot run and are removed, with the `tools/dev-*.js` launchers they called.
  `tools/mcp-crud-smoke.js` spawns the installed `mcp-abap-adt` for stdio by default.
- **CI packs and installs all five packages** and checks that no package took a sibling from the
  registry instead of this build; it packed only `lib` and `core`. It also builds the Docker image
  and runs both commands in it.
- `--help`: a message class is no longer described as the exception to the responsible rule, and the RFC
  requirement says the module is compiled by `npm install`.
- The compose health checks asked `/health`; the server answers `/mcp/health`.
- **The integration tests read no `.env` from the working directory or the repository root.** `environment.env`
  in `tests/test-config.yaml` is a sessions-store name, as the docs said, resolved exactly as
  `--env=<name>` (under `auth_broker.paths.service_keys_dir`, else the platform directory); it was
  resolved against the repository root, and a missing destination fell back to a `.env` in the working
  directory or the root — the lookup the server dropped in 16.0.0. Hard mode passes the same file to the
  server (`--env` / `--env-path`, with `--auth-broker-path`) and refuses to start without a destination
  instead of defaulting to `./.env`. `ClassCrudClientDirect`, which builds its own connection, primes the system
  context itself; it passed only through what an auth-broker setup left in the process, and failed the
  responsible guard with a destination read from `environment.env`.
- **A test that creates and deletes its own object never touches a shared one.** `assertNotSharedDependency`
  refuses, before any request, a name listed in `shared_dependencies`: the function-include suite was
  configured onto the shared function group, which it would have created and deleted, and the views a
  BDEF suite creates are checked the same way. `deleteView` runs in cleanup whether or not the run created
  the view, so it no longer deletes a shared one — it reports it, and the run fails naming it. A BDEF suite
  whose test case lacks `root_view_name` / `root_view_source` says so, instead of `view undefined`; the
  profiling suite requires its class to be the shared, runnable one and shows the answer when no trace id
  comes back.
- **`npm run shared:setup` and `shared:teardown` fail when they cannot reach the system** or the config has
  no `shared_dependencies`. They passed, having done nothing — a green run that read as "set up".
- The release notes linked `doc/installation/…`; the workflows checked out submodules the repository
  no longer has (the empty `.gitmodules` is removed).

## [16.0.1] - 2026-10-04

### Fixed

- **`initialize` reports the installed version in `serverInfo.version`.** Every transport read
  `npm_package_version`, which npm sets only for a process it starts itself (`npm run`, `npx`);
  started by an MCP client, by `node`, or by `mcp-proxy` (as Glama's image does), the server
  answered `1.0.0` whatever was installed. `mcp-abap-adt` now reads `@mcp-abap-adt/core`'s own
  manifest, and `mcp-abap-adt-compact` reports its own version, as `--version` already did. The
  bin smoke test now checks `initialize` from an installed tarball as well.
- **`@mcp-abap-adt/core` carries `mcpName` again, so the MCP Registry can take it.** `mcpName` stayed
  in the root manifest — `@mcp-abap-adt/lib` — when the server moved to `server/`, and the registry
  reads it from the package `server.json` names. No `core` from 10.0.1 to 16.0.0 had it, and the
  registry entry stopped at 8.8.1. `docs/deployment/MCP_REGISTRY.md` now says where it lives and
  that `npm publish` precedes `mcp-publisher publish`.

## [16.0.0] - 2026-10-03

Migration: [`docs/MIGRATION-16.0.md`](docs/MIGRATION-16.0.md).

### Breaking

- **Authentication runs on `@mcp-abap-adt/auth-broker` 4, `connection` 10, `auth-providers` 5 and
  `auth-stores` 3, and the server serves exactly four authentications**: basic (HTTP or RFC), SNC
  (RFC only, no user and no password), `jwt` / `authorization_code` (browser login; an ABAP or XSUAA
  service key) and `jwt` / `none` (a token you hold). A destination that states anything else —
  `certificate`, `kerberos`, `saml` or another `jwt` grant — is refused at startup, naming the
  authentication (a `saml` destination with no grant is refused with `lacks: grantType`).
- **A `.env` states its authentication.** `SAP_AUTH_TYPE` has no default, and a `jwt` `.env` states
  `SAP_GRANT_TYPE`; without them the destination is refused (`Destination "X" lacks: authType` /
  `grantType`, with a hint to regenerate it with `mcp-auth generate-env --grant`). The `mcp-auth`
  command comes from `@mcp-abap-adt/auth-broker-cli`.
- **An XSUAA service key needs `XSUAA_MCP_URL`** in `sessions/<destination>.env`: the key carries the UAA,
  not the system.
- **An `--env` / `--env-path` `.env` is read and written back** with a renewed token,
  whatever `--unsafe` says. A destination is read once per process: a changed `.env` takes effect on
  restart. A named destination's session is read from `sessions/<destination>.env` only with
  `--unsafe`: a `jwt` / `none` token there is refused without it (`lacks: authorizationToken`, with a
  hint).
- **Nothing is looked up in the working directory.** Finding configuration where the process happens to
  start is a vulnerability: a server started inside someone else's project took their settings and
  credentials. A `.env` there is no longer read — pass `--env-path=./.env` (or `--env=<name>`, `--mcp`,
  YAML); without one there is no default destination (stdio: inspection-only). The working directory is
  gone from `getPlatformPaths` too.
- **`--auth-broker`, `MCP_USE_AUTH_BROKER` and YAML `auth-broker` are removed**; their only purpose was to
  switch the working-directory `.env` off. A leftover form stops the start, naming the form used ("was
  removed in 16.0.0 — remove it from the configuration") — drop it from client configs.
- **The master system is determined from configuration, or by a request in the cloud.** The setup-time
  master-system lookup is gone (setting a destination's context up builds no connection), and cloud versus
  on-premise is the kind the connection was built for (`SAP_SYSTEM_TYPE`, else `jwt` is cloud), never a
  guess from the URL. On-premise nothing is asked: the master system is `SAP_MASTER_SYSTEM`, or left out
  of the request when none is set. A cloud destination without
  `SAP_CLIENT` uses the system's default client.
- **A created object always carries a responsible person; the master system only when known.** The
  responsible comes from, first found: the tool's own argument (`CreateTransport`'s `owner`); the
  `x-sap-responsible` header; `SAP_RESPONSIBLE` in the destination's own `.env` (the `--env` /
  `--env-path` file or `sessions/<destination>.env`), then in the process environment; else the login —
  on-premise the destination's `SAP_USERNAME`, the `x-sap-login` of an `x-sap-url` connection (not of a
  destination request), the process `SAP_USERNAME`; on a cloud system only `systeminformation`'s user. A create (or a transport without an owner) that finds none
  (SNC or a token you hold, with no `SAP_RESPONSIBLE`) is refused before any request —
  `"error": "system_context_missing"`, naming `SAP_RESPONSIBLE`, the header and the login (or, when a
  cloud system could not be reached, saying to retry when it is available) — where it used
  to be sent with an empty or missing responsible. `CreateBehaviorImplementation`, whose adt-clients class
  is built with an empty system context, now passes the responsible and master system itself. The one
  exception is a message class: it is created with the system's own default responsible (adt-clients'
  message class create takes none, as in 15.x). The master system comes from `x-sap-master-system` (no
  tool takes it as an argument), `SAP_MASTER_SYSTEM` (destination `.env`, then process), else a cloud system's
  id; otherwise it is left out of the request, as before — never refused. Reads are unaffected. On a
  cloud connection an empty value is filled from `systeminformation` even when a host's request scope
  carries its key as `undefined`. `SAP_RESPONSIBLE` from any source now wins over every login, outside a request scope that carries
  `responsible`. The process environment is read once: a change while the server runs is not picked up. The
  `--env` file's `SAP_RESPONSIBLE`, `SAP_MASTER_SYSTEM` and `SAP_USERNAME` are no longer copied into the
  process environment: they are that destination's own, and over HTTP/SSE they had become every other
  destination's fallback. `getSystemContext()` no longer reports `SAP_USERNAME` as `responsible`.
- **`@mcp-abap-adt/adt-clients` is pinned to `~24.1.0`**: the refusal relies on its `protected
  systemContext` being read where a value is sent, which a minor release could change. Its service
  definition, transformation and access control builders write `adtcore:responsible=""` when the value is
  empty; the refusal is what keeps that from being sent.
- **An embedder's own cloud connection is no longer recognised by its URL.** A connection the factory did
  not build is cloud only when the server's `systemType` option or `SAP_SYSTEM_TYPE` says so; otherwise
  nothing is asked of the system, and a create without configured values is refused.
- **The browser callback port is `61001`** unless `--browser-auth-port` says otherwise (it was `5000`,
  `4000` and `4001` by transport).
- **`x-sap-destination`, `x-sap-auth-type` and `x-sap-refresh-token` are no longer read**; a direct
  connection is `x-sap-url` with `x-sap-jwt-token`, or with `x-sap-login` and `x-sap-password`.
- **`AUTH_BROKER_PATH` is one base directory** (the value is not split).
- **`DeletePackageLow` lost `connection_config`**; a connection comes from the destination alone.
- **`@mcp-abap-adt/lib` public API**: `registerAuthBroker`, `getAuthBroker`, `ConfigLoader`,
  `buildRuntimeConfig` and `AuthBrokerConfig` are gone; `AuthBrokerFactory` has a new surface
  (`defaultDestination`, `getBroker`, `settingsFor`, `getProvider`, `settle`) and needs a
  `browserStrategy`; `ConnectionContext` carries `credential: IAuthProvider`;
  `BaseMcpServer.setConnectionContext` and the three transport servers take `IDestinations`.
  `@mcp-abap-adt/core` no longer depends on `@mcp-abap-adt/auth-broker`.

### Added

- **SNC logon over RFC** (`SAP_AUTH_TYPE=snc`, `SAP_SNC_PARTNERNAME`, optional `SAP_SNC_QOP`,
  `SAP_SNC_LIB`, `SAP_SNC_MYNAME`): passwordless, through an installed SNC product such as a Secure Login
  Client. `@mcp-abap-adt/sap-rfc-lite` stays an optional dependency.
- **Every authentication and connection parameter in three forms, in one table**: CLI, YAML and, for seven
  of them, an environment variable (`--browser`, `--browser-auth-port`, `--allow-destination-header`,
  `--system-type` and the rest); precedence CLI, environment, YAML. An invalid port, enum or flag value is
  refused at startup, naming the parameter. YAML holds configuration only: a key that looks like a secret
  is refused, naming the key.
- **One connector construction, three credential sources**: a destination's provider, the request's
  headers, or a credential an embedder hands over.
- **`requestContextFromHeaders`** (`@mcp-abap-adt/lib/request-context`) and the optional
  **`IDestinations.systemContextFor`**: the request scope a request's headers state, and the responsible,
  login and master system a destination's own `.env` states. `RequestContext` gains `login` (the
  destination's `SAP_USERNAME`, or an `x-sap-url` basic connection's `x-sap-login`): the responsible when
  none is stated, on a connection that is not cloud. A resolver's `{}` means a cloud system that gave
  nothing; `null` means not asked.
- **`ListTransports`** filters by the effective responsible alone, no longer by a raw `SAP_USERNAME`.
- **Shutdown that settles**: on `SIGTERM`, `SIGINT` or the end of stdin the server stops accepting, waits
  up to 30 s for logins and refreshes in flight, and flushes every session; a secret that could not be
  stored, a login or refresh still running at the deadline, a server that did not close, or a failed settle
  exits `1` with one stderr line per fact (the destination and the error class, never a secret).
- **Destination names are vetted** before any file is read (letters, digits, `_`, `.`, `-`), and an env file
  named with `--env` / `--env-path` that does not exist is refused naming the parameter and the path.
- **Errors in the server's own words**: `Destination "X" lacks: <fields>` with a hint, and
  `Destination "X" uses <type> / <grant>, which this server does not support`; never a value read from a
  file. Under HTTP and SSE a refused credential is answered with the provider's own fixed words (status
  `500`) instead of `Internal Server Error`.

### Changed

- **The docker files documented `MCP_DESTINATION`, which no code ever read.** They now show the real ways:
  `--mcp=<name>` in the container command, YAML `mcp` through `--config`, or `x-mcp-destination` with
  `--allow-destination-header`; the compose files set `AUTH_BROKER_PATH=/app`.
- **The documentation describes the four authentications**, the parameter table, the `.env` write-back and
  the restart rule; the stale `npm install -g @mcp-abap-adt/auth-broker` and the 5000/4000/4001 port
  defaults are gone, in the help text as well.
- **The npm tarball carries no working documents**: `docs/superpowers/` is excluded from `files`.
- **The tests are type-checked in CI and in the release workflow** (#268). `npm run test:check` ran
  nowhere, so a test that used a type it did not import ran green while the type check failed; both
  workflows now run it after the build.
- **`MCP_TEST_CONFIG` names the integration-test config a run reads** (#266), so one checkout carries a
  config per system; a named file that does not exist fails the run instead of falling back to the
  template.

### Fixed

- **`x-sap-responsible` and `x-sap-master-system` are read.** They were written to the connection's
  metadata and read by nothing; they now enter the request scope over HTTP and SSE, for destination and
  `x-sap-*` connection requests alike, and a request with `x-sap-*` connection headers reads the process
  configuration too.
- **`SAP_LANGUAGE` from `--env-path` reaches the objects it creates** (#182).
  The env file goes to the auth broker's session store, which never fills
  `process.env`; the launcher bridged six system-context keys from it and not
  the language, so every object created through such a session took the
  library's default language. The bridge now lives in `@mcp-abap-adt/lib/config`
  (`hydrateSystemContextFromEnvFile`, `ENV_FILE_CONTEXT_KEYS`) and carries
  `SAP_LANGUAGE`; a value already in the process environment still wins. The
  responsible and master system are no longer among its keys: they are read
  as the file's destination's own (see Breaking).
- **`SAP_SYSTEM_TYPE` in the `--env` / `--env-path` file beats YAML `system-type`.** The argument
  parser wrote the YAML (or CLI) system type into the process environment before the env file was
  read, and the file's value, which never replaces one already set, was lost: YAML `cloud` beside
  `SAP_SYSTEM_TYPE=onprem` in the file built the cloud connector. The precedence is now resolved after
  the file joins the environment, as for the connection type: the CLI, then the environment (the file's
  value included, never over one set before), then YAML. A word in the environment that is not
  `onprem`, `cloud` or `legacy` stops the start, naming the key without quoting it.
  `ArgumentsParser.parse()` and `ServerConfigManager` (`@mcp-abap-adt/lib/config`) no longer write
  `SAP_SYSTEM_TYPE` into `process.env`: an embedder that parses the configuration itself reads
  `systemType` / `systemTypeSource` from the parsed config.
- **The login URL reaches stderr without `DEBUG_AUTH_LOG`.** The browser strategy prints the URL to
  open (`--browser=none` / `headless`, or `auto` when it could not open one) through the broker's
  logger, which is silent unless `DEBUG_AUTH_LOG=true`: the user never saw it and the login timed out.
  The strategy now gets a logger whose prompts are lines on stderr always; its warnings, errors and
  debug lines stay behind `DEBUG_AUTH_LOG`. Nothing goes to stdout.
- **`GetInactiveObjects` reads the older document and keeps a function module's group** (#266).
  BASIS 7.40 answers `adtcore:objectReferences`, which the reader did not know: it answered `count: 0`
  over inactive objects. It now reads that document, refuses a root it does not know instead of
  answering an empty list, and gives each entry its `parentName` (the group of a function module, from
  `adtcore:parentUri`), so the entry can be handed to `ActivateObjectLow` as it is.
- **The shared test setup activates a function module through its group** (#266). The module's own name
  stood in the group's place in the address, and the whole activation batch answered
  `500 invalidFunctionGroup`.
- **Enhancement types ADT does not expose are named as such** (#267). `GetEnhancementSpot` on a plain
  enhancement spot, and `GetEnhancementImpl` on a class enhancement, answer that the object is not
  available through ADT (Eclipse opens it in SAP GUI) instead of passing a raw `500` on; a BAdI
  implementation is answered as having no source, and a source code plugin asked under a spot name
  gets the hint to read it with `enhancement_spot "enhoxhh"`. A plugin read under `enhoxhh` that
  fails keeps its own failure. What worked keeps one request and its answer.

## [15.1.0] - 2026-10-01

### Added

- **Compact reads: search, where-used, data and a package's contents** (#259).
  Compact serves a host without a pipeline of its own, and these are ordinary
  investigation steps it could not take at all: the command launches without the
  search group, and nothing routed where-used or data.
  - `HandlerSearch` — objects by name or mask, optionally by type, capped.
  - `HandlerWhereUsed` — the objects that use one object, capped with the total
    kept (on premise, a standard class answered 107,141 references); a function
    module is addressed under its group.
  - `HandlerGetData` — rows of a table or CDS view, or what an ABAP SQL
    `SELECT` names with its columns, conditions and order.
  - `HandlerGet` `part: contents` for a `PACKAGE` — its members, one line each:
    name, type, description, capped by `max_results` (default 100) with the
    total said (a package of 257 members on premise: 11,260 characters, against
    45,705 as the core reader's JSON; the trial's top-level local package lists
    11,619 entries and answers 100 of them in 3,491 characters).

  All four read, so they live in `compact-readonly` and serve `--exposition=ro`
  as well: compact is 25 tools, 16 of them read-only.
- **Dumps filtered by what they are about** (#261). `RuntimeListFeeds` with
  `feed_type: dumps` and compact `HandlerDumpList` take `runtime_error`,
  `exception`, `object_name`, `package` and `component` (each `contains`)
  beside `user` (`equals`), `from` and `to` — sent as one `$query` on the
  attributes the dumps feed's descriptor declares. `contains` ignores case: on
  the BTP ABAP environment (2026-10-01) three spellings of one runtime error
  matched the same dumps, 66 of 200, and an unknown one none. A value with a blank, a
  comma or a parenthesis is refused before the request, and a dumps filter on
  another feed is refused rather than dropped. Needs `@mcp-abap-adt/adt-clients`
  24.1.0.
- **Every dump entry carries its `dump_id`**, the id `RuntimeGetDumpById`
  takes; that tool accepts the entry's URI as well.
- **`GetUnitTestResult` in the `readonly` group too.** Fetching an ABAP Unit
  run's result by its `run_id` only reads, so a read-only caller may do it. It
  is a copy of the `high` tool — the same name, schema and handler — and stays
  in `high`.

### Changed

- **A feed list follows SAP's pages** (#261). SAP answers at most 100 entries
  per feed request whatever `$top` asks (the descriptor declares `paging
  max="100"`; `$skip` is ignored) and offers the next page as a `rel="next"`
  link bounded by `to`. `max_results` (compact: `top`) now reads page after
  page up to the count asked, at most 1000, and answers `next_to` when more
  remain — pass it back as `to` to read on. Without a count it reads 50, the
  feed's own page size, the same way. `to` is inclusive: a page starts
  with the entries of the previous page's last second again (four on one
  boundary on the BTP ABAP environment, 2026-10-01), so an entry is answered
  once, and a page asks for its repeats as well as the entries still wanted.
  Nothing is remembered between calls, so an answer never ends inside a
  second: it holds entries newer than `next_to`, and reading on from it starts
  with that second whole — nothing repeats, nothing is skipped. An answer may
  therefore hold a few entries fewer than asked. A second holding more entries
  than asked is answered whole instead, more than asked, and reading on starts
  from the second before it; SAP pages by time alone, so a second holding more
  than one request's 100 is answered as far as SAP gives it and named in
  `incomplete_second`.
- **A dump's summary is the dump's own root** (#261). `RuntimeGetDumpById`'s
  `summary` is read from the default view's `dump:dump` attributes — runtime
  error, exception, title, terminated program, time, user — and the source
  position where it terminated, from the `…/runtime/dump/termination` link,
  whose `adt://<system>` prefix is dropped so the URI is the ADT path. It picked keys by name out of the whole
  document before, and answered chapter titles. Compact `HandlerDumpView`
  `view: summary` answers that summary alone; ADT's own summary view answered
  a document without the root.
- **`GetPackage` and `ReadPackage` answer a summary of the package** — name,
  description, type, super-package, software and application component,
  transport layer, ABAP language version, responsible, and the number of
  sub-packages; with `detail: full` every sub-package by name and description
  as well; and the metadata document itself with `detail: raw`. The
  document carries every sub-package: a top-level package answered about
  950,000 characters on the cloud trial (5,815 sub-packages, no member object),
  which an MCP client refused, and `ReadPackage` sent it twice. The same package
  now answers 327 characters (`sub_package_count: 5813`); on premise a
  structure package with 1,222 sub-packages answers 351.
- **A tool present in two groups is exposed once, from `high`.** When a
  readonly tool shares its exact name with a tool of an exposed `high`/`low`
  group, `ReadOnlyHandlersGroup` withholds its own copy, whatever dedup
  strategy is passed — one server cannot register two tools under one name.
  `readonly` alone → from `readonly`; `readonly` + `high` → once, from `high`.
  `HandlerExporter` now hands the read-only group the high/low names as well
  (with `NoDedupStrategy`, so it still lists `Read<X>` beside `Get<X>`), and
  `tools/generate-tools-docs.js` documents such a copy under Read-Only.

## [15.0.0] - 2026-09-30

### Changed — BREAKING

- **ABAP Unit tools are one simple operation per test carrier.** A tool does one
  thing to one kind of object, with the fewest parameters that say which; a
  general tool with an object type and a dozen optional parameters is harder for
  a model to call right and for a tool search to find. On adt-clients 24, which
  runs tests per object type.

  | carrier | write the tests | run them |
  |---|---|---|
  | class | `CreateUnitTest`, `UpdateUnitTest`, `DeleteUnitTest` (`class_name`, `test_class_source`) | `RunUnitTest` (`class_name`) |
  | CDS view | `CreateCdsUnitTest` (view check, test class, tests — one call), `UpdateCdsUnitTest`, `DeleteCdsUnitTest` | `RunCdsUnitTest` (`class_name`) |
  | report | `CreateProgramUnitTest`, `UpdateProgramUnitTest` (`program_name`, `test_class_source`) | `RunProgramUnitTest` (`program_name`) |
  | function group | `CreateFunctionGroupUnitTest`, `UpdateFunctionGroupUnitTest` (`function_group_name`, `test_class_source`) | `RunFunctionGroupUnitTest`, `RunFunctionModuleUnitTest` |

  Every `Run*` starts the run, waits for it within a bound and answers the
  result; a run that outlasts the bound answers its `run_id`, and
  `GetUnitTestResult` fetches the result later. Every write locks, writes,
  unlocks and activates. A report's tests go into a test include the tool
  creates in the report's package and pulls into the report; a function
  group's into a test include whose `INCLUDE` ADT adds to the group itself.
  Measured on premise (2026-09-30) through all four integration suites, soft
  and hard mode.

### Removed — BREAKING

- **`GetUnitTest`, `GetUnitTestStatus`, `GetCdsUnitTest`,
  `GetCdsUnitTestStatus`, `GetCdsUnitTestResult`.** A `Run*` tool answers the
  result itself; `GetUnitTestResult` answers about any run by its id, whatever
  started it. The functions stay exported from `@mcp-abap-adt/lib` for the
  compact facade, which keeps its granular status and result tools.
- **The low-tier unit-test tools** — `RunClassUnitTestsLow`,
  `GetClassUnitTestStatusLow`, `GetClassUnitTestResultLow`,
  `LockClassTestClassesLow`, `UnlockClassTestClassesLow`,
  `UpdateClassTestClassesLow`, `ActivateClassTestClassesLow`. The lock pair
  addressed members adt-clients 24 no longer has.

### Migration

- `CreateUnitTest` used to **start a run** (`tests[]`); it now writes a class's
  tests. To run them call `RunUnitTest` with `class_name`.
- `RunUnitTest` takes `class_name` instead of `tests[]` and answers the result,
  not a run id to poll.
- `UpdateUnitTest` and `DeleteUnitTest` took a `run_id` and always failed; they
  now take `class_name` (and `test_class_source` for the update).
- `CreateCdsUnitTest` now also writes the tests (`test_class_source`) and
  activates the class; `description` is gone.
- Instead of `GetUnitTest`/`GetUnitTestStatus`/`GetCdsUnitTest*`, read the
  `Run*` answer; for a run that had not finished, `GetUnitTestResult` with its
  `run_id`.
- `GetUnitTestResult` takes `run_id` alone: `with_navigation_uris` and `format`
  left the tool (the compact result facade still takes them).
- Compact: `HandlerCreate`/`HandlerUpdate` for `UNIT_TEST` take `class_name`
  and `test_class_source`, and `HandlerDelete` takes `class_name` (they took
  `tests[]` and `run_id`); `HandlerUnitTestRun` and the status and result
  facades are unchanged.
- Integration config: the unit-test cases changed and two were added
  (`program_unit_test`, `function_group_unit_test`) — copy them from
  `tests/test-config.yaml.template`.

### Changed

- **Eleven tool descriptions say what the tool does, and nothing else** — no
  denials, no other tools' names, no protocol notes. A description is read by a
  model and indexed by a tool search, and every word it carries pulls the tool
  toward queries with that word. `GetWhereUsed`, `ReadFunctionModule`,
  `GetFunctionModule`, `RuntimeListFeeds`, `CreateServiceBinding`,
  `CreateServiceDefinition`, `GetLocalTestClass`, `UpdateLocalTestClass`,
  `DeleteLocalTestClass`, `AddTransportObject`, `RemoveTransportObject`; and the
  `transport_number`, `object_name` and `position` parameters of the two
  transport tools. The `…LocalTestClass` tools describe the include they read
  and write; "the unit tests of a class" belongs to the ABAP Unit test tools.
  No name, schema or behaviour changed.

## [14.1.2] - 2026-09-30

### Fixed

- **Publishing an OData V2 service binding could not succeed.** `UpdateServiceBinding`
  took `service_name` and `service_version` — `service_name` is required on the tool
  surface — and dropped both, because the library had nowhere to put them. A V2
  publication job resolves the service from them, so the job answered `200` with
  `SEVERITY ERROR` naming an EMPTY service and version `0000`: *"Activating Local
  Service Endpoint of service ␠ with version 0000 failed"*. The binding was active and
  `srvb:allowedAction` named the very action asked for.

  `@mcp-abap-adt/adt-clients` `^23.0.5` (was `^23.0.4`) takes them per protocol, so
  this handler now passes them for `odatav2` and not for `odatav4`, where the request
  names its target on its own. Measured there on **all four binding variants**: both
  V2 ones refuse without the fields and succeed with them, both V4 ones succeed
  without them — so the axis is the protocol, not the UI/Web API category. See that
  package's ERRATA, *"A V2 publication job resolves the service by name and version"*.

  The two parameter descriptions said the job "no longer carries" these fields. It
  carries them again for V2, and they now say which protocol uses them and that V4
  ignores them.

  Found while removing the probe objects from #248: two V4 bindings unpublished
  through this tool and the V2 one did not, which made the comparison single-variable.

- **A binding anybody had open could not be published or unpublished at all.**
  `UpdateServiceBinding` passed `analyseLock` to its LOCK, so the `403` that means
  *an editing session holds this binding* was a refusal: *"User … is currently
  editing ZMCP_E2E_V2"*. adt-clients' ERRATA is explicit that this one `403` is to
  be ignored — the publication job needs no lock of the caller's, and Eclipse posts
  it after its own LOCK's `403` — and names the strategy for it,
  `analysePublicationLock`, which answers a lock without a handle instead.

  **But `analysePublicationLock` alone would have opened a second hole**, found in
  review: it forgives by STATUS — `403` — and is built on `analyseException`, which
  sees only documents. A `200` naming no lock handle is therefore no failure to it
  either, and the caller is handed the same empty handle as for the `403`. A login
  page on an expired session is a `200`, so "publish when there is no handle" would
  publish after a lock that never happened — exactly the check `analyseLock` had
  been doing.

  So the handler passes its own composed strategy, `analysePublicationLockAnswer`:
  `analyseLock` first, so a `2xx` without a handle stays a refusal, and the `403`
  forgiveness after it. An empty handle then means one thing only, which is what
  lets the handler publish without a handle and send no UNLOCK — there is nothing to
  release. `withLock` is untouched.

  Measured the hard way. A publication whose client gave up at 120 s — the job takes
  ~133 s — left the lock behind, and the unpublish that followed was refused. With
  the two changes the same call went through, and the wire shows both fixes at once:

      POST …/bindings/zmcp_e2e_v2?_action=LOCK&accessMode=MODIFY  -> threw 403
      POST …/businessservices/odatav2/unpublishjobs
      params {"servicename":"ZMCP_E2E_V2","serviceversion":"0001"}

## [14.1.1] - 2026-09-29

### Fixed

- **The documented way to generate a `.env` from a service key did not run.** Four
  places told a reader to install `@mcp-abap-adt/connection` and then invoke
  `mcp-auth auth -k <service-key>` — a command from a different package, with flags
  it does not have. Measured: `mcp-auth auth -k …` answers `Unknown command: auth`.
  Two more places, the runtime help in `utils.ts` and the launcher's, named
  `sap-abap-auth` instead, which is coherent — `@mcp-abap-adt/connection` really does
  ship that bin, and it really does still work — but it is the superseded path: token
  handling moved to `@mcp-abap-adt/auth-broker`, which is a direct dependency here and
  ships `mcp-auth` and `mcp-sso`.

  All six now say the same measured thing:

      npm install -g @mcp-abap-adt/auth-broker
      mcp-auth --service-key path/to/service-key.json --output .env

  Worth naming because half of this was in the RUNTIME help — what a user reads when
  the connection failed, which is the worst moment to hand them a command that does
  not exist. Reported from the README; both halves were wrong, in different ways, and
  neither would have been found by fixing only the name.

## [14.1.0] - 2026-09-29

### Added

- **`GetServiceBindingPreviewUrl` — the browser URL for a published service binding,
  which no document carries.** ADT's Preview button does not ask the server for a
  URL: it builds one, and the path segment after `feap/` is not a token but a
  `##`-joined descriptor of the service, shifted by 20 (0x14) and percent-encoded as
  UTF-8 — which is why bytes above 0x7F arrive as `%C2%XX`. The rule was derived from
  a URL Eclipse produced for an on-premise V2 binding and **verified by re-encoding
  it byte for byte**; that pair is the fixture in `feapDescriptor.test.ts`, and the
  handler test asserts the tool reproduces that exact URL.

  What it reads, and why each one is needed, all of it measured rather than assumed:

  | descriptor part | where it lives |
  |---|---|
  | service | `srvb:services/@srvb:name` — **not** the service definition: a trial binding answered `services="ZUI_TRAVEL"` with definition `ZTRAVEL_SD` |
  | version | `srvb:content/@srvb:version` (`minorVersion`/`patchVersion` belong to neither URL) |
  | protocol | `srvb:binding/@srvb:version`: `V2` → `odatav2`, `V4` → `odatav4` |
  | entity set, target | `expose … as <alias>` in the service definition — the ALIAS is the entity set |
  | navigation | an association or composition of the exposed root view |
  | annotation service | `<service>_VAN`, the generated Gateway Vocabulary Annotation (object type `IWVB`) |

  **Of the segments, the server reads two — and that was measured, not assumed.** The
  page at `…/feap/<segment>/flp.html` is static; the resource that decodes the
  descriptor is `<segment>/manifest.json`, reachable with the ordinary ADT token,
  which is how every claim below was settled without a browser. Asking one descriptor
  after another on a trial (OData V2): the **service** becomes the manifest's service
  `uri`; the **entity set** becomes `ListReport|<entitySet>`, and a bogus one answers
  a list report with no page under it. The navigation, the target entity set and the
  `_VAN` segment are **not read** — empty, bogus and plain wrong values all answered
  the same nested page, because the server derives the navigation from the service's
  metadata, and it normalises the CDS name while doing so (`_children` came back as
  `to_children`). So only the entity set is required; the other segments are still
  filled, because that is the shape Eclipse produces.

  **It still refuses to invent what it cannot read.** Without an entity set there is
  no `preview_url` — the answer carries `missing`, the entity sets to choose from, the
  service and `$metadata` URLs, and, when the binding is unpublished, a note saying
  nothing answers until it is. A URL with one guessed segment is indistinguishable
  from a working one until it opens nothing.

  **OData V4 is a different descriptor**, and the first version of this shipped the V2
  one for both. Seven parts, the service's URL PATH first and the BINDING last:

      /sap/opu/odata4/sap/<binding>/srvd/sap/<service>/<version>/##Root##_children##Child##<service>##<version>##<binding>

  Decoded from two URLs Eclipse produced for one binding — its root entity set and its
  child — and both are byte-exact fixtures. Part 5 is the service (a wrong one answers
  `200` with the nested pages gone), part 7 the binding (the service there answers
  `401`, the authorisation check reads it); the navigation is not read here either. A
  V4 binding has no `_VAN` object at all: publication creates a service group
  (`SCO2`/`SIA6`), no `IWVB`.

  **On BTP the preview opens on the browser host.** `<id>.abap.<region>.hana.ondemand.com`
  serves ADT and answers a browser `401 WWW-Authenticate: Basic` — unanswerable, since
  the credential is a propagated token and the bearer header a pasted URL cannot carry;
  `<id>.abap-web.<region>.hana.ondemand.com` serves the BTP logon and then the page.
  So `preview_url` carries the `abap-web` host and the service URLs keep the ADT one.
  On premise there is no such split and nothing changes.

  **`client` and `language` are not the caller's to supply.** They come from
  `/sap/bc/adt/core/http/systeminformation`, which this server already reads for a
  request's system context, so the URL ends `…&sap-ui-language=EN&sap-client=100` by
  itself. The parameters remain as overrides and an empty `client` suppresses it. The
  lookup cannot fail the tool: that endpoint answers `null` where absent but THROWS
  otherwise, so a failure is reported in `note` beside a URL that is still answered.

  **The service URL is read from ADT when ADT names one.**
  `…/businessservices/<protocol>/<BINDING>?servicename=…&serviceversion=…` is what the
  Service Binding editor reads for its own "Service URL" field; when it answers, that
  answer wins and `service_url_source` says `system`, otherwise the composed URL
  stays and says `composed`. Measured on a trial it answers empty even for a service
  whose `$metadata` answers `200`, so it only adds information.

  **A Web API binding has no preview at all** — `srvb:binding/@srvb:category` is `0`
  for UI and `1` for Web API — and says so, with the service and `$metadata` URLs,
  instead of carrying a FEAP URL that opens nothing.

  The exposed root view is read only when a navigation is wanted and none was given,
  so the usual cost is two requests. A projection spells its navigation a third way —
  `_children : redirected to composition child X` — which the first version did not
  read, and answered `associations: []` for a view that has one.

- **`part` on the compact `HandlerGet`: `source`, `metadata` or `urls`.** Compact is
  one tool per OPERATION, so "which aspect of this object" is an argument of the read
  rather than a twenty-third tool — and it is the same parameter the object-oriented
  tiers still lack, where eight `Get*` tools fetch a metadata document and discard it
  while the `Read*` that would answer it is hidden by the Read-vs-Get dedup.

  `metadata` routes to the readers that actually return the document (sixteen object
  types have one); `urls` routes to `GetServiceBindingPreviewUrl` and therefore exists
  for a service binding alone, which is the honest size of it.

  **A part the type does not offer is refused by name, never substituted.** Asking for
  `urls` on a class answers `part=urls is not available for object_type=CLASS. It
  offers: source, metadata.` — the refusal carries what to ask instead, and answering
  the source would be a success meaning something other than the question. The refusal
  is returned the way the router returns an unsupported operation, so both paths
  through the surface have one shape. A missing `object_type` stays the router's own
  refusal rather than gaining a second voice.

  `@mcp-abap-adt/lib/handlers/read` grew from 35 to 54 exports for this: the metadata
  readers and the preview tool. The read-only half still reaches no write route —
  `compactCapabilitySplit` checks that against the import graph, not the intention.


### Fixed

- **Hard mode could not start the server at all.** The integration harness spawned it
  with `--exposition=readonly,high,low`, and `high` and `low` are mutually exclusive —
  correctly so — which `validateExposition` refuses, so the launcher exited before
  serving anything: `Invalid exposition: 'high' and 'low' are mutually exclusive`. Hard
  mode is the only mode that proves the server starts and registers its tools, so it
  was the one check that could not run. It went unnoticed because it is opt-in: soft
  mode, the default for mass regression, calls handlers in-process and never spawns
  MCP. The exposition is now a config key, `integration_hard_mode.exposition`,
  defaulting to `readonly,high`; one run covers one tier and `readonly,low` serves the
  other. Asking for both was never a test of anything.

- **The `--exposition` help advertised a combination the launcher refuses.** The
  examples listed `readonly,high,low (all handlers)`, so a reader who followed the
  documentation got a startup error. They now list `readonly,low` and say in one line
  that no value serves every handler at once.


## [14.0.1] - 2026-09-28

### Fixed

- **The help text described a surface neither command has, and the compact command
  had no exposition of its own.** 14.0.0 moved the facade out and taught
  `validateExposition` to refuse `compact`, but `--help` still listed it among the
  sets — `--exposition=compact        (compact facade only)` — and
  `mcp-abap-adt-compact` printed that same help, offering `readonly`/`high`/`low`,
  which it does not serve, under a USAGE line naming the other command.

  - `mcp-abap-adt --help` lists `readonly, high, low`, and says in its place that the
    compact facade is its own command with its own default.
  - `mcp-abap-adt-compact --help` names itself in USAGE and documents **its** sets.
  - **`mcp-abap-adt-compact --exposition=ro|rw`**: `rw` is the default — all 22
    tools, every access, which is what a local server gives — and `ro` serves the 13
    that change nothing. `ro` is not a filter over one list: no create, update,
    delete, activate, lock, unlock, unit-test run or profiler run is IN the list, so
    a client cannot call one (verified from installed tarballs: 22 tools with 9
    writes against 13 with 0). A set of the object-oriented surface is refused by
    name, pointing at `mcp-abap-adt`.
  - `ServerConfigManager.generateHelp` takes `program` and `expositionSection`, so a
    sibling command documents its own vocabulary instead of inheriting one that does
    not apply.

  - **An empty value is refused, not defaulted.** The first version treated "no
    flag" and "flag with nothing in it" alike, so `--exposition="$MODE"` with an
    unset variable opened all 22 tools — writes included — and
    `--exposition=ro --exposition=` overrode a deliberate `ro` the same way (found in
    review). The default belongs to an ABSENT flag; a flag that is present but says
    nothing is a caller who meant something and lost it in a shell, so it fails at
    startup. `--exposition` with a following flag rather than a value counts as empty
    too.

  Two mistakes of mine while writing this, both caught before release: the first
  version REFUSED `--exposition` on the compact command instead of giving it `ro`/`rw`
  (the user's correction), and the `ro` branch first wrapped the entries in an object
  literal, which closes over the startup context — the P1 from PR #240 review, in a
  new place. It builds a real `CompactReadOnlyHandlersGroup` now, so the per-request
  context reaches the handlers.


## [14.0.0] - 2026-09-28

Migration: [`docs/MIGRATION-14.0.md`](docs/MIGRATION-14.0.md).

### Changed

- **The compact facade left `lib` for three packages of its own.** It exists for a
  host that cannot build a retrieval pipeline — a small context, no tool-RAG, no way
  to select tools per request — and must still drive ABAP through MCP. Such a host
  needs a tool list short by construction, and a package whose default IS that list
  cannot be misconfigured into something else.

  | package | carries | bin | licence |
  |---|---|---|---|
  | `@mcp-abap-adt/lib` | handlers, registries, embeddable — **minus** the compact tools | no | Apache-2.0 |
  | `@mcp-abap-adt/compact-readonly` | the 13 compact tools that change nothing | no | Apache-2.0 |
  | `@mcp-abap-adt/compact-modify` | the 9 that write, lock, activate or execute | no | Apache-2.0 |
  | `@mcp-abap-adt/core` | transports, launcher, `mcp-abap-adt` | yes | AGPL-3.0-only |
  | `@mcp-abap-adt/compact` | the compact server, `mcp-abap-adt-compact` | yes | AGPL-3.0-only |

  Versions move in lockstep: the compact packages are one decomposition of the same
  `lib`, and independent numbers would create combinations nobody has run.

- **`core` no longer serves `--exposition=compact`.** The value is recognised and
  refused, naming the package that serves it — a configuration asking for a tool
  list it will not get should fail at startup rather than start with tools missing.
  This breaks nobody in practice: the consumer that drives this repo indexes all the
  tools itself and never wanted the facade, and whoever does want it installs the
  command.

- **One launcher, two commands.** `main()` in `@mcp-abap-adt/core/launcher` is
  exported and takes `extraGroups`, `exposition` and `includeSearch`, so
  `mcp-abap-adt-compact` is a twenty-line bin over the same configuration,
  transports and auth rather than a second copy of four hundred lines. It self-starts
  only when it is the program, so an import does not start a server, and each bin
  calls `main()` itself. `--version` on the compact command answers the compact
  package's version, not core's.

### Added

- **`@mcp-abap-adt/lib/handlers/read` and `/write`** — the 35 and 69 handler
  functions the facade routes to, in halves, because one barrel of all 104 would
  relink every write route into `compact-readonly` and defeat its own split.
  `@mcp-abap-adt/lib/compact-shared` exports the facade's kernel: object types, the
  CRUD matrix, the schemas, the lifecycle helpers and `dispatchCompact` — data and
  dispatch, no handler, which is what makes it shareable by both halves.

- **The capability split is asserted against the module graph, across packages.**
  `compactCapabilitySplit.test.ts` walks the imports from each package's entry —
  relative files AND bare specifiers — and holds that `compact-readonly` never names
  `@mcp-abap-adt/lib/handlers/write` or the modifying package, that its manifest
  declares only `lib` as a dependency, that the modifying half DOES reach the write
  routes (so a split that lost them fails too), and that each of the 22 tool files
  belongs to exactly one half.

- **The compact surface has its own frozen fixture and its own generated page.**
  `lib`'s `surface.json` lost 22 rows; they moved to `compact/tests/fixtures/`, where
  `compactSurface.test.ts` freezes them from the packages' entry builders — a ratchet
  that loses its subject silently is worse than no ratchet. `compact/docs/AVAILABLE_TOOLS.md`
  is generated from the BUILT packages (`npm run docs:tools` in `compact/`), refusing
  a stale build, and `lib`'s generator no longer writes a compact page.

- **`binSmoke` covers the third bin.** It packs all five packages, installs the
  tarballs into an empty directory and runs both commands: `mcp-abap-adt --version`
  answers core's version and `mcp-abap-adt-compact --version` answers compact's.


## [13.1.0] - 2026-09-28

### Changed

- **No parameter description names a transport request, and nothing in the tree
  names the system it was measured on.** The rule is the user's and it is about
  agnosticism, not retrieval: *we do not know who will use this, where, or how, so
  we state only what we know.* A tool's text says what the tool does and what its
  parameters mean; a request number from somebody's landscape is not part of that.

  - **78 transport-number literals removed from parameter descriptions**, across 78
    files — one real request 73 times, four more once or twice each. `Transport
    request number (e.g., …). Required for transportable objects.` now reads
    `Transport request number. Required for transportable objects.`, and the three
    transport tools whose text turns on the request/task distinction keep the
    distinction and lose the example. The worst case was not retrieval: an example
    request number is a value a model can copy into a write, and it addressed a
    real transport.
  - **The system id is gone from the whole tree** — descriptions, code comments,
    test comments, test data, captured fixtures, the installation guides, the test
    template and this changelog's own history. What a measurement note knows is the
    platform and the date, so `on E19 (2026-09-26)` reads `on premise
    (2026-09-26)`, and `Measured on E19 (BASIS 816) and E98 (BASIS 756)` reads
    `Measured on BASIS 816 and on BASIS 756` — the release is the fact that
    mattered. `--env=…/e19.env` reads `--env=…/your-system.env`; a `SAP_MASTER_SYSTEM`
    example reads *the three-character SID*; captured fixtures carry `SID`, beside
    the `SAPUSER01` they already carried. Test data keeps its numbers under a
    placeholder prefix (`SIDK9…`), so every assertion still pairs with its input.
  - One of these was a live defect rather than a wording problem:
    `GetNodeStructureLow`'s `node_id` description explained `"0000"` by naming the
    system that answered an empty body for it.
  - **And then every other name went with them: 255 of 370 tools, 350 parameter
    descriptions, 169 distinct strings.** `Class name (e.g., ZCL_MY_CLASS).` reads
    `Class name.`; `Package name (e.g., ZOK_LOCAL, $TMP for local objects).` reads
    `Package name.`; `Optional for local objects ($TMP).` reads `Optional for local
    objects.` — ABAP Cloud has no `$TMP` anyway. Constraints that change the call
    stay word for word ("must already exist", "required for validation", "start
    with Z or Y", the REQUEST/TASK distinction). What goes is only the example.
    A couple needed a sentence rather than a deletion: the software component no
    longer names two components, and the search pattern explains `"*"` as a prefix
    match instead of listing masks.
  - **Naming rules left with the names, and so did the CTS lesson.** A tool works
    with any object the caller is authorised for, whatever it is called, so "must
    follow SAP naming conventions", "start with Z or Y", "for the customer
    namespace", a behaviour pool's conventional name and the worked ABAP snippet in
    the function-module source parameter are all gone (28 descriptions). The
    consumer's skill carries the naming rules and answers for the validity of what
    it sends. The same cut trimmed 104 `transport_request` descriptions: `request`
    is a word a description may use, a number never is, so the text keeps `not a
    task` — the one fact that decides whether this call succeeds — and drops how CTS
    works, which tool to call after it, and `CTS_WBO_API 020` / `SADT_RESOURCE 017`.
    What stays is a limit that says what fits in the parameter ("up to 26
    characters", the field-label lengths) and the transport tools' own text, where
    request against task IS the subject of the tool.

### Fixed

- **The tool docs now show the text the model receives, not the text a regex could
  parse out of the source.** Three reviewer findings on PR #244 were one defect in
  three costumes: a Zod `.description` is a prototype getter and was invisible; a
  description built as `'…' + '…'` was cut at the first literal; a template literal
  printed `${commonObjectTypeSchema.description}` verbatim, because no regex
  evaluates an interpolation. `generate-tools-docs.js` keeps the source parse for
  structure — which tools exist, their files, tiers and schema shape — and takes
  every description from the BUILT definitions through `HandlerExporter`, the same
  strings a consumer's RAG indexes. Beside the interpolation, this filled in five
  compact parameters that were documented as empty because their schema is a
  shared constant the regex could not follow.

  **And reading `dist` is only correct while `dist` is current, so that is checked
  rather than assumed.** A reviewer edited `DeleteClass`'s description, ran
  `docs:tools` and got success with the previous text in the documents, because the
  script did not build. `docs:tools` now builds first, and the generator refuses to
  run when `dist` is missing or older than any source file, saying how far behind it
  is and what to do. The check throws rather than exiting: a unit test requires this
  module, and a generator that kills the process from inside a test run is its own
  defect. The "fall back to the parsed text" path is gone — it was the mechanism
  that let wrong text look like success.

- **The generator dropped everything after the first string literal of a
  concatenated description.** It reads source with regexes rather than importing
  the built definitions, and the pattern stopped at one literal — so five tools
  lost a whole sentence each from the generated docs: the legacy refusal notes on
  `GetCdsUnitTest`, `GetCdsUnitTestStatus`, `CreateCdsUnitTest` and
  `GetStructuresList`, and the polling bound on `GetCdsUnitTestResult`. What made
  it visible was cosmetic — `git diff --check` flagged two trailing spaces, which
  were the seam where the text had been cut (found by a reviewer on PR #244). The
  generator reads the whole `+` chain now, in the tool description and in every
  parameter description.

### Added

- **The description ratchet covers parameter descriptions too, in every class.**
  `toolDescriptionsCarryNoLiterals.test.ts` checks every `description` anywhere in
  an input schema, not only the tool's own text: three classes (a package, a
  customer-namespace object, a transport number) over both, six assertions. The
  transport class carries two shapes — `<SID>K9…` and a plain letters-and-digits
  number like `ER121235`, named by the user — and a message number, a release and a
  short SAP code (`CTS_WBO_API 020`, `BASIS 816`, `TK127`) sit in the self-check as
  text that must stay allowed. Two more refinements came out of running it:
  - **A format placeholder is not a name.** `YYYYMMDDHHMMSS` matched the
    customer-object pattern on its leading `Y`; a token built only from the letters
    of a date is allowed by rule, and the self-check states it.
  - **The generated prefixes count.** A function group's includes are `L<group>…`
    and its main program `SAPL<group>`, so the customer name starts one character
    in. The first pattern missed `LZOK_FG_MCP01F01` in five descriptions and the
    widened one found them — the ratchet caught what the sweep did not.

  **And it read one shape of schema only, which a reviewer found.** Eight tools
  declare a flat map of Zod fields rather than JSON Schema — no `properties`
  wrapper, and in Zod 4 `.description` is a getter on the prototype, so
  `Object.entries` never saw it. `CreatePackage` and seven others were not checked
  at all: the literal was put back into `CreatePackage`'s `transport_request` and
  every assertion stayed green. The walker now reads `description` by access
  instead of by enumeration and recurses through Zod's wrappers, and the coverage
  guard asserts PER TOOL — the only tools with no parameter text are the two that
  take no parameters (`TAKES_NO_PARAMETERS`), because a total of ">500" hid a whole
  shape reading as zero. Two things the fix immediately caught: `SearchSource`'s
  `packages` named a package and a prefix mask in its examples, and
  `ListServiceBindingTypes`' `response_format` was a bare enum with no description
  at all.

## [13.0.2] - 2026-09-28

### Fixed

- **A tool description is search text, and an incidental literal in it retrieves
  the wrong tools in bulk** (#241). *"Transport request optional for `$TMP`
  objects"* sat in 30 `Delete*` descriptions, so any request mentioning `$TMP`
  pulled the delete tools into the top of a consumer's tool-RAG. Measured in
  a consumer's retrieval — two collections, 0.7/0.3 fusion, translation, k=15,
  developer role:

  | query | `Delete*` in the top 15, before | after |
  |---|---|---|
  | "Які пакети в $TMP маємо?" | 12 | 1 |
  | "Create class … in package $TMP" | 3, `CreateClass` third | 1, `CreateClass` second |
  | create CDS / program / update in `$TMP` | 3–4 | 1–2 |

  The wording without the literal was never worse on any query.

  `$TMP objects` reads `local objects` now, which is also the more accurate
  sentence: ABAP Cloud has no `$TMP` at all. The other incidental literals went
  with it — a sample mask in `SearchObject`, a message class in
  `ReadMessageClassMessage`, a namespace example in `SearchSource`. Parameter
  descriptions are untouched here: the calling model reads them, retrieval does
  not index them, and the literals in them are a larger replacement of their own
  (254 of 370 tools, 464 occurrences — the follow-up).

### Added

- **`toolDescriptionsCarryNoLiterals.test.ts` — the rule is kept by a test.** No
  tool description names anything concrete: a package (`$TMP`, `$ANY`), a
  customer-namespace object or prefix (`ZCL_DEMO`, `ZOK*`, `YFOO_BAR`), or a
  transport number. A bare mask names nothing and stays allowed — `Z*`, `Y*`,
  `/NS/Z*`, any-namespace — and the test's own self-check pins both lists, so
  neither a new literal nor a regex tightened against a legitimate mask passes
  silently.

  Ranking is not what it measures: that is measured by loading the descriptions
  into a RAG and querying it, which is where the table above comes from. The test
  keeps the rule in the repository where descriptions are authored and where no
  RAG runs — without it the next `$TMP` returns and nothing here notices until a
  consumer's retrieval degrades. Green on arrival: 370 descriptions, none naming
  anything concrete.

### Changed

- `docs/user-guide/AVAILABLE_TOOLS*.md` regenerated, which also picks up the
  `CheckPackage` wording 13.0.1 changed and did not regenerate.

## [13.0.1] - 2026-09-28

### Fixed

- **`mcp-abap-adt --version` died on every installed copy.** The launcher read
  `path.join(__dirname, '..', '..', 'package.json')`: from `server/dist/` that
  reaches the repo root in a checkout — whose manifest is `@mcp-abap-adt/lib`, so
  it answered the LIBRARY's version — and from an installed package it reaches
  `node_modules/@mcp-abap-adt/`, the scope directory, which never has a manifest.
  So the CLI the MCP registry points at answered
  `[MCP] launcher failed: ENOENT … node_modules/@mcp-abap-adt/package.json`
  for anyone who installed 13.0.0. One level up is `server/` in a checkout and
  the package root when installed, and in both it is `@mcp-abap-adt/core`'s own
  manifest, which is what this CLI should state.

  Found by installing the published 13.0.0 tarball into an empty directory and
  running each bin — which is how `@mcp-abap-adt/auth-broker` 3.0.4 had found the
  same class of defect one release earlier, and 13.0.0 took that fix without
  performing that check. `release:dry` reporting `Published: 2  Skipped: 0` does
  not cover it: packing proves a tarball builds, not that anything inside it runs.
  The three other bins in the installed tree were healthy — `mcp-auth` and
  `mcp-sso` 3.0.4, `sap-abap-auth` 9.4.2.

### Added

- **`binSmoke.test.ts` — a bin that does not start is now a failing test.** It
  packs both packages, installs the two tarballs into a temporary directory and
  runs `mcp-abap-adt --version` from there, asserting it answers `core`'s own
  version. Verified in both directions: it fails with the old path (the same
  `ENOENT`) and passes with the fix. `SKIP_BIN_SMOKE=true` skips it where packing
  is not available, and says so.

## [13.0.0] - 2026-09-27

Migration: [`docs/MIGRATION-13.0.md`](docs/MIGRATION-13.0.md).

**No MCP tool changed** — not a name, not a parameter, not an answer shape; the
generated tool docs moved only their date, which is the check for that. What
changed is what a refusal does: a number of them now arrive as refusals where
they arrived as success.

### Changed

- **`@mcp-abap-adt/adt-clients` 22 → 23.0.4, and the release interprets nothing.**
  Every member takes an `options.analyse`; no member applies a verdict of its own;
  the readings four of them had built in now ship as named strategies in
  `@mcp-abap-adt/adt-strategies`. 79 members grew the parameter in the same
  release.

  Here that took the call sites accepting an `analyse` from 275 to **513** in
  `src/handlers` alone, and every one of them carries a strategy now.
  `handlerInvariants.test.ts` resolves them from the type checker, so a call added
  without one fails the build; its exception list is gone, because all four
  entries were members whose tailored default 23 removed — the reason to pass
  nothing inverted into a reason to pass exactly `analysePublication`,
  `analysePublicationLock`, `analyseMessageClassMessage(msgno)` and
  `analyseUnitTestStart`.

  A call with no strategy has no verdict at all: whatever HTTP accepted is a
  success, including the refusals ADT embeds in a `200`. That is the class of
  defect this repository has been closing since 8.10.0, and 23 moved the
  responsibility for it from the library to us.

- **Every reading 22 applied by default is injected now** — ATC, the profiler,
  the feeds, the executors, transports, object versions, run ids, and the
  read-edit-write of a message class. Most of those defaults are typed `unknown`,
  so the compiler flagged none of them: a result set left to its default answers
  the document, and a projection that reads `.length` or walks an array runs over
  a string without complaint.

- **`analyseLock` refuses a `2xx` that names no lock handle** and returns SAP's
  answer as `raw_body`, on every lock including the LockX tools.

- **A high-level delete runs `checkDeletion` first** and sends no delete for an
  object the check reports as absent.

- **The rest of the contract**: `interfaces-adt` 9 → 11, the new
  `interfaces-adt-connection` 1.0.0 (`IAbapConnection` and `IAdtWireResponse`
  moved there), `interfaces-network` 2.0.0 as a direct dependency,
  `interfaces-auth` 1 → 2, `auth-broker` 2 → 3.0.4 (one options object, the token
  provider inside it as `provider`, and it requires `refreshTokens`),
  `auth-providers` 2 → 4.2.1, `auth-stores` 1.2.4, `connection` 9.2.1 → 9.4.2,
  `adt-strategies` 0.6.0, `logger` 0.4.1.

  The last two of those are packaging fixes in the family's own CLIs rather than
  anything this project calls differently: `auth-broker` 3.0.4 made
  `@mcp-abap-adt/logger` a runtime dependency, because `mcp-sso` imported it while
  it was only a dev dependency and died on `Cannot find module` from an installed
  tarball; `logger` 0.4.1 stopped printing `PinoLogger initialization error` at
  import, building its `PinoLogger` on first call instead. Both are worth taking
  here so this project's tree holds one copy of each at the fixed version.

- **`sap-rfc-lite` ^0.1.0 → ^0.2.1 is load-bearing on RFC.** It is the range
  `connection` itself declares, and adt-clients' `ERRATA.md` says why: a package
  can be saved only once per ABAP session (`PAK/058` — the message says *locked*,
  but it is `CL_PACKAGE`'s in-memory instance buffer, not an enqueue), and the
  connector is what keeps a non-stateful request out of the stateful context —
  over HTTP from 9.3.1, over RFC from 9.3.2, and from 9.3.4 on a reused
  conversation whose server context is reset after each call.

  **`0.2.1`, not `0.2.0`, and the difference is invisible at run time.** 0.2.0 was
  packed from a stale `lib/`, so its JS client has no `resetServerContext`: the
  connector found no reset and fell back to a new RFC connection per stateless
  call — correct, and about 1010 s for a full RFC run instead of about 684 s.
  `connection` 9.4.2 raises its own minimum for exactly that, which also makes npm
  replace a 0.2.0 already in a lockfile. Declaring `^0.1.0` at the root, as this
  project did, put 0.1.x there for an RFC consumer to load; the root range has to
  move with the connector's.

- **Third-party, in range**: `@modelcontextprotocol/sdk` 1.30.1, `axios` 1.20.0,
  `express` 5.2.1, `fast-xml-parser` 5.11.1, `pino` 10.3.1, `zod` 4.6.5, `dotenv`
  18.0.4, `biome` 2.5.14, `jest` 30.5.2, `ts-jest` 29.4.14, `tsx` 4.23.15.

  Not taken, and not an oversight: **`typescript` 7** and **`@types/node` 26** (on
  versions we follow SAP — `ts-jest` 29.4.14 still declares
  `peerDependencies.typescript: ">=4.3 <7"`), and **`lint-staged` 17**, which
  wants `node >=22.22.1`, above the floor this project declares. Node 26 is
  supported by `auth-broker` 3.0.2 and `auth-providers` 4.2.1 as an *install* fix
  — under Node 26 npm skips a release whose `engines` excludes it and silently
  takes an older major — and this project's open `>=22.0.0` was never subject to
  that. It is still not a deployment target: the CF buildpack lists 20, 22 and 24.

### Fixed

- **`GetInactiveObjects` dropped every entry** it was meant to list.
- **`GetObjectVersions` answered `{"ok":true}`** instead of the versions.
- **`--browser` and `--browser-auth-port` had stopped reaching the login** —
  ignored since auth-providers 2.0. `AuthorizationCodeProviderConfig` replaced
  both fields with an `authorization` strategy, and TypeScript runs no
  excess-property check on a `const` passed to a constructor, so every OAuth
  callback landed on the package default (61001) rather than the port the IdP has
  registered.
- **An untyped deletion message is not an error**, and every `del:message` of a
  deletion answer is read.
- **`LockClassTestClasses` answered a response object as the lock handle** —
  `lockTestClasses` answers an `IAdtResponse` in 23 where it answered the bare
  handle, and the call goes through an `as any`. `UnlockClassTestClasses` had the
  other half: a refused release reported as success.
- **`RuntimeListFeeds` lists feed variants**, read out of the feed list, and the
  profiler no longer wipes its own defaults for options a caller did not give.
- **A package is saved once per ABAP session**, and over RFC each save gets its
  own.
- **The polygon and the suites that build their own fixtures stop reporting
  success over a refusal.** 69 calls in `src/__tests__` and
  `src/lib/search-source` had no strategy; 25 `await`s dropped an `IAdtResponse`
  entirely, so `ensureSharedPackage` logged "Created" over a refused create and
  `safeDelete` — which classified a *thrown* message — reported `deleted` for
  every object a teardown failed to remove. Two unlocks in a `finally` ignored a
  refused release, the shape that left an enqueue on `ZMCP_SHR_I_BDFL` and locked
  every later run out; they report it by name now.

- **A group activation is three requests, and only the third says what
  happened.** `POST /activation/runs` answers `202` with the run id in
  `Location` and an empty body — which parses to zero messages and reads exactly
  like "no errors". So `shared:setup` logged *"Group activation completed
  successfully"* over eleven objects that stayed inactive, with not one SAP
  message to say why, and `ActivateObjectLow`'s group path answered
  `activated: null` for every call. `lib/strategies/activationRun.ts` waits on
  `getActivationRun` (long-polling, bounded) until `runs:status` settles and then
  reads `getActivationResults`, where the `chkl:messages` are. The tool answers
  `run_status`, `messages` and a real `activated` now — `null` only for a run that
  has not settled — and the setup's retry is driven by the inactive list rather
  than by the accept. Re-run on a BTP trial 2026-09-28: `runs:status finished,
  8 message(s)`, all eight warnings (`Key must have the type Inverted Individual
  on the database`), `Confirmed active: all 30 object(s)`.

- **`CheckPackage`/`CheckPackageLow` required a `super_package` they never
  sent.** The guard refused before any request, so a package with no parent —
  `super_package: ""`, which is what a top-level package has — could not be
  checked at all: measured on a BTP trial 2026-09-28, the suite's own
  `ZMCP_SHR_PKG` answered `isError: true` with nothing on the wire while the
  other nine check tools passed. The member takes
  `check({ packageName }, status?, options?)`, and the parameter's own
  description had said it does not reach the endpoint all along. It stays
  accepted and is no longer required; the surface ratchet records the relaxation
  rather than having its fixture edited.

- **`DEBUG_HTTP_WIRE` — there was no HTTP wire log at all.**
  `@mcp-abap-adt/connection` logs the session, the CSRF token and the critical
  section and nothing about a request, and `logWire` is an RFC transport option
  the HTTP transports do not take, so `DEBUG_CONNECTORS` answered nothing when
  the question was *what did we send and what came back*. Finding the
  `CheckPackage` cause needed a throwaway script that wrapped `makeAdtRequest` by
  hand. The switch lives in `connectionFactory` now, symmetric with
  `DEBUG_RFC_WIRE`: method, URL, params, headers with their values redacted by
  name, and bodies clipped at `DEBUG_HTTP_BODY_CHARS`, on stderr.

- **A refused check says what it refused.**
  `expect(response.isError).toBe(false)` printed `Expected: false / Received:
  true` and nothing else, so the `CheckPackage` refusal was invisible from the
  suite; all fifteen assertions in that file raise the handler's own payload now.


### Removed

- **`fetchNodeStructure` from `@mcp-abap-adt/lib/utils`** — a deprecated stub that
  threw `fetchNodeStructure not implemented in AdtClient yet` on every call, for a
  member that has existed for several majors.
- **`src/lib/strategies/atcRun.ts`** — its `answering()` turned the `AdtSAPError`
  that `resolveCheckVariant` and `createWorklist` threw back into a response; both
  answer an `IAdtResponse` in 23, so it had no callers left.

### Verified

- **On premise, soft mode** (PR #230): HTTP **47/47 suites, 105/105 tests**;
  RFC **43/47, 100/105**, the four failures all one finding — `RfcTransport` keeps
  one ABAP session for the connection's lifetime, so a stateless read after a
  create on the same connection answers `400 SADT_RESOURCE 007` while a fresh
  connection answers `200`. That is the connector's decision to make, and
  `connection` 9.4.x with sap-rfc-lite 0.2.0 is where it is made.
- **On a BTP trial, cloud, on this branch's own versions**: the full soft-mode
  sweep, **48/48 suites and 108/108 tests**, nothing left on the system. Two
  skips remain and both are the platform saying no — programs do not exist on
  ABAP Cloud. Within it: the auth-broker path (`Session ready`, every suite on a
  connection from the broker), the class unit-test workflow including the
  test-classes lock and its release, the feed descriptors and dump entries
  parsed, the group activation read from its run's results, and the BDEF+BIMPL
  suites creating, activating and deleting their own views.

- **The dumps test reads the feed rather than one user's dumps.** It required
  `params.dumps_user` and skipped without it, so on a machine whose config named
  no user it never ran; a user filter is not what it is about. It lists what the
  system shows, picks a dump and reads it — measured on the trial: `5 dump(s) in
  the feed`. The only skip left there is a system with no dumps at all.
- Unit: **111 suites / 1704 tests**. `tsc --noEmit` clean on all three projects,
  `biome check` clean, `release:dry` reports `Published: 2  Skipped: 0`.

## [12.0.0] - 2026-09-24

Migration: [`docs/MIGRATION-12.0.md`](docs/MIGRATION-12.0.md).

### Added

- **Five tools for a transport request's object list**, which is what
  fr0ster/mcp-abap-adt#221 asked for: `ReadTransportObjects`,
  `RemoveTransportObject`, `AddTransportObject`, `CreateTransportTask` and
  `ReadTransportActionLog`.

  The problem they answer: **deleting an ABAP object does not free its name.**
  The CTS object-directory entry stays on the request that carried it — on
  purpose, so that transporting the request deletes the object in the target
  system too — and until it is detached, creating the same name again is
  refused with `CTS_WBO_API 019`, *even passing that same request as the
  transport*. The ways out were releasing the whole request, shipping
  everything else in it, or SE09 by hand. It was found the hard way: two
  shared function groups in an on-premise integration polygon became
  permanently unusable.

  Two things the tools cannot soften, both measured against an on-premise
  system on 2026-09-21:

  - **`position` is required for a removal, and is what makes it do
    anything.** Twenty-two objects asked for by `pgmid`/`type`/`name` alone
    each answered `200` with the usual echo document, and a re-read found all
    twenty-two still on the task. `ReadTransportObjects` is where the number
    comes from — there is nowhere else.
  - **`target_user` is required for a task.** Without `tm:targetuser` the
    server resolves an empty owner and refuses with `400 SCTS_ADT_MSG 009`,
    *"User  does not exist in the system (or locked)"* — two spaces where the
    name should be.

  And one thing the answers say rather than hide: **a `200` from a user action
  is not evidence.** The endpoint echoes whatever it was asked about, for an
  entry that exists and for one that never did, so `RemoveTransportObject` and
  `AddTransportObject` answer `accepted: true`, `removed`/`added: "unknown"`
  and the reading that would settle it — `ReadTransportActionLog`, or a
  re-read of the objects.

  **Neither carries `success`**, though every other write in this repository
  does. There it means the write happened; here it would contradict the field
  beside it, and a reader who stopped at `success` would skip the re-read that
  is the only thing establishing the outcome.

  Objects live on **tasks**: a request displays its tasks' entries and refuses
  to detach one, saying the entry "does not exist in request/task". Every tool
  says so where a caller will read it.

### Changed

- **BREAKING: the contract comes from the packages that declare it.**
  `@mcp-abap-adt/interfaces` is gone from this project's dependencies. It last
  shipped 51.0.0 and nothing further will: `adt-clients` 22.0.0, `connection`
  9.2.1 and `adt-strategies` 0.4.0 all take `interfaces-adt@^9` directly, while
  the facade carries `^7`. Keeping it would have put two majors of the contract
  in one tree, and they differ — 9's `IAdtWireResponse` extends
  `IHttpWireResponse` from `interfaces-network@2`, 7's does not.

  111 import statements in 108 files under `src/`, plus
  `server/src/AuthBrokerConfig.ts`, now name the package the contract lives in:

  | package | names taken |
  |---|---|
  | `@mcp-abap-adt/interfaces-adt@^9.0.0` | 18, from `IAdtError` and `IAdtResponse` down to `TRANSPORT_SEARCH_CONFIGURATIONS_URL` |
  | `@mcp-abap-adt/interfaces-utils@^1.1.0` | `ILogger`, `LogLevel` |
  | `@mcp-abap-adt/interfaces-auth@^1.2.0` | `ITokenRefresher`, `ITokenProvider`, `ITokenResult` |
  | `@mcp-abap-adt/interfaces-auth-sap@^1.0.0` | `SapAuthType`, `IServiceKeyStore`, `ISessionStore`, `IAuthorizationConfig`, `IConnectionConfig` |

  Nothing was renamed, so **a consumer of this library changes an import path
  and installs the packages it names.** `interfaces-network` is not among them
  because nothing here imports from it.

  **`@mcp-abap-adt/lib/utils` no longer re-exports the contract.** The star
  export was described as re-exporting the header constants; those live in
  `interfaces-network` now, and measured before removing it, nothing in this
  repository imported one through there. A consumer who did takes them from
  `@mcp-abap-adt/interfaces-network` directly.

- **BREAKING: a write's body has one channel, `options.source`.**
  `interfaces-adt@9` merged what used to be `options.sourceCode` (ABAP text),
  `config.document` (an XML metadata document), `config.ddlCode`,
  `config.ddlSource`, `config.testClassCode` and an `options.xmlContent` that
  nothing ever read. Every member in adt-clients 22 reads `options?.source`.

  ```diff
  - await domain.updateMetadata({ domainName, document: patched }, { lockHandle });
  + await domain.updateMetadata({ domainName }, { source: patched, lockHandle });
  ```

  This reaches a caller of the MCP tools not at all — no tool parameter
  changed — and a caller of `@mcp-abap-adt/lib`'s handlers not at all either.
  It is recorded because of how it was found: **the compiler flagged 8 of the
  ~38 call sites**, the ones whose member has two overloads. The rest would have
  compiled and silently sent no body, so they were found by reading the
  contract instead of the error list.

- **`@mcp-abap-adt/adt-clients` `^22.0.0`, `connection` `^9.2.1`, `logger`
  `^0.4.0`, `adt-strategies` `^0.4.0`.** The adt-clients major is what carries
  the five transport members above, with the two required arguments their first
  run against a server measured. `connection` 9.2.1 also drops its optional
  `kerberos` dependency, so an install no longer builds a native module for a
  code path nothing reached.

  `taskTypeChanged` joins `READING_BY_SLOT` for `changeTaskType`, new in
  adt-clients 22. `resultSets.test.ts` is what found it — `resultsFor` throws on
  a slot with no reading, and every transport tool failed until it was declared.

- **Dependencies removed that nothing imports**, measured over every `.ts`,
  `.js`, `.mjs` and `.cjs` outside `node_modules`, plus the npm scripts and the
  husky hooks: `xml-js` and `@mcp-abap-adt/header-validator` (both **runtime**,
  so both shipped in the tarball), `cors`, `express-rate-limit`,
  `serve-handler`, `commander` and `open`, and the `@types/diff` and
  `@types/js-yaml` stubs that duplicate declarations those packages now ship
  themselves. `pino`/`pino-pretty` lose their duplicate dev entries and stay as
  runtime dependencies, because `@mcp-abap-adt/logger` declares them as peers
  and this repository's `.npmrc` sets `legacy-peer-deps=true`.

  `jest-util` looked like the same case and is not: with
  `install-strategy=nested` in `.npmrc`, `ts-jest` cannot find it unless this
  package declares it, and `npm test` fails before a suite runs. It stays, with
  that reason written beside it.

- **Third-party majors: `js-yaml` 5, `diff` 9, `dotenv` 18,
  `@modelcontextprotocol/inspector` 2.** All three runtime majors keep a
  CommonJS entry, which this build needs.

- **Node and TypeScript versions follow SAP, and `CLAUDE.md` now says so.**
  `@types/node` moves **down** to `^22`, matching `engines.node` rather than the
  newest release, and the CI and release matrices run **22 and 24** instead of
  22/25 and 22/24/25: SAP BTP Cloud Foundry supports 22 and 24, 20 was removed
  on 2026-04-30, and odd-numbered releases are not on the platform. `typescript`
  stays on `^6.x` — no CAP package declares a `typescript` peer, but `cds-typer`
  and `cds-types` are developed on `^6.0.3`, `ts-jest` 29.4.13 declares
  `typescript: ">=4.3 <7"`, and an external consumer type-checks against this
  project's declarations on 6.

- **`overrides` is gone.** It pinned `@hono/node-server` to `^2.0.5` against an
  sdk that declared `^1.19.9`; sdk 1.30.1 declares `^1.19.9 || ^2.0.5` itself,
  and a clean resolve of the sdk alone lands 2.1.1 with no help.

- The earlier statement of this release's dependency set — `adt-clients
  ^20.0.0`, `adt-strategies ^0.3.0`, `interfaces ^46.0.1` — is superseded by
  the rows above; it was written when the five transport tools landed, before
  the contract split reached this repository.

  `adt-strategies` 0.3.0 brings `analyseActivation` reading
  `activationExecuted` as three states, so an activation with nothing to do is
  no longer answered as a refusal.

  Five slots arrive with the client — `removedObject`, `addedObject`,
  `createdTask`, `actionLog`, `objects` — and each gets a reading in
  `READING_BY_SLOT`, which is what `resultSets.test.ts` insists on: a slot
  adt-clients adds arrives at the table, not as an unshaped answer at a call
  site.


### Added

- **`DEBUG_RFC_WIRE` and `DEBUG_RFC_BODY_CHARS`** — the RFC wire can be asked
  what it carried: the request headers and both bodies on the debug channel,
  off unless asked for.

  It exists because an investigation stopped for want of it. #222 reports
  `CreatePackage` losing `superPackage` over RFC while the identical call
  succeeds over HTTP, and the connector logged `RFC → POST
  /sap/bc/adt/packages` and a status — nothing about the document, so whether
  what this repository builds reaches `SADT_REST_RFC_ENDPOINT` intact could
  not be answered at all.

  Setting the variable is enough. `RfcTransport` writes only when it has both
  the option and a logger, and the server's own path builds its connection
  with none — so asking for the wire brings one at `debug` where nothing else
  supplied it. It writes to **stderr**: in stdio transport stdout carries
  JSON-RPC, and a debug switch that interleaves `RFC HEADERS: …` with the
  protocol would take the session down, which is worse than printing nothing.
  A logger the caller already has is used as it is and never redirected.

  An environment variable rather than an argument: the question is asked by
  whoever is sitting in front of a misbehaving on-premise system, not by code,
  and an argument would have to be threaded through every call site for a
  switch nobody sets in production. `DEBUG_CONNECTORS` already works this way.

  `@mcp-abap-adt/connection` `^8.1.0` is what makes it possible, and is also
  why the output is safe to paste into an issue: it replaces the values of
  `Authorization`, `Cookie` and anything matching `token`, `secret`,
  `password`, `credential` or an API key with `[redacted]`, keeping the names.
  **Bodies are clipped, not redacted** — `DEBUG_RFC_BODY_CHARS` sets the
  ceiling, default 2000, `0` for the size alone and `Infinity` for all of it —
  so a body carrying a credential would still be logged. This is for a payload
  under suspicion, not for routine logging.


## [11.0.0] - 2026-09-21

### Added

- **ABAP Test Cockpit, as three tools.** `RunATC` composes the three calls an
  ATC run is — the check variant, a worklist for it, then the run — because
  `AdtAtc` deliberately stopped being `IAdtRunnable` in 19.0.0 and left the
  composing to whoever calls it. `GetATCRunStatus` answers the server's own
  word for the state and the one flag the client derives from it;
  `GetATCFindings` reads the worklist into findings a caller can act on —
  object, source position, priority, which check ran and what it said — with
  the counts per priority beside them. `wait` decides only whether the server
  holds the request: the findings are written into the worklist either way,
  so `worklist_id` is in every answer and `run_id` only when there is a run to
  poll. A worklist a run has not filled yet says so, rather than reading as a
  clean check.

- **`CheckMetadataExtension` and `CheckMetadataExtensionLow` take `version`**
  (`active` | `inactive`, default `active`). The DDLX checkruns endpoint does
  not fall back to whichever version exists, unlike the DDLS one: measured on
  a live system, an activated extension answers `processed` for `active` and
  `notProcessed` — "Error while reading the object … from the database" — for
  `inactive`, and an extension that was never activated answers the mirror
  image. The shipped default is `inactive`, so every activated extension was
  unanswerable through these tools. Reported by @eseuve in #178.

### Fixed

- **A blank cell no longer moves every value below it up a row.** ADT sends an
  empty cell in a data preview as a self-closing `<dataPreview:data/>`, which
  the regular expression reading the document could not match. The cell was
  dropped, its column came back short, and every value below the first blank
  attached itself to the wrong record — silently, with nothing in the answer
  to say so. `GetSqlQuery` and `GetTableContents` both carried it. The reading
  is a parser now, injected on the `query` and `contents` slots rather than
  called from inside the handler, so entities are decoded as well and a short
  column is padded instead of shortening the rows after it. Found by
  @mpauspor (#179) and @anggakharisma (#180), each on their own system.

- **The answers that had become refusals.** Five behaviours turned into
  failures during the migration, each because something an adt-clients method
  used to do inside itself became this repository's job. A check reports its
  findings again instead of refusing on them (27 `CheckX` tools — and
  `CheckFunctionGroup`, which could not answer at all, since SAP reports
  `MESSAGE(G46)` for every function group); a pre-write check informs a write
  rather than being turned into a false failure by the wrong reading; a write
  that landed is a success even when the unlock afterwards was refused; a
  create that worked is confirmed by reading the object back; and a name that
  is not free is an answer rather than an error. Reported as #183 by
  @azzarabe for the function-group half.

- **A lock nobody released now reaches the caller.** When an unlock fails, the
  write still succeeded — and the note about the held lock travels on the
  answer that is actually returned, across the activation that follows, across
  the steps of a `sequence`, and out on an exception when the next call throws
  rather than answers. Previously it was reported instead of the result, then
  dropped on every path that answered something afterwards.

- **The installation guides no longer recommend a 45-second deadline.**
  `.env.example` shipped `SAP_TIMEOUT_DEFAULT=45000` uncommented and the three
  platform guides told readers to copy it. `@mcp-abap-adt/adt-clients` removed
  that default deliberately: an aborted request is retried into a new session
  while the ABAP session underneath keeps the enqueue locks, leaving the object
  locked and inactive. Nothing in the code was cutting anything at 45 s — only
  our own documentation could arm it.

- **Three development-scope advisories resolved in range** — js-yaml (high),
  browserslist (high) and baseline-browser-mapping (moderate), all transitive
  under `jest`. One lock update rather than three separate bumps, and no
  `overrides` entry: an override pins a version the tree never asked for and
  keeps pinning it long after the advisory is history.

- **`AUTH_BROKER_PATH` survives a Windows drive letter.** The value was split
  on both `:` and `;`, which tears `D:\tools\project` in two. Quiet on the
  same drive, invisible from another. Contributed by @mpauspor (#185).

### Changed

- **Legacy support (BASIS < 7.50) is parked**, on `parked/legacy-support`,
  until it can be tried against a live system. `available_in` declared
  `legacy` on 142 tools and nothing here had ever run against such a system —
  an environment nobody has verified is a claim rather than a fact. The
  documentation page regenerates itself the moment any tool declares it again.

- **`detail: 'full'` on a data preview answers the whole document's parse**,
  not a chosen few of its fields, so nothing a caller could reach through the
  generic parse before is missing from it.

- **The corpus gained the documents these changes are written against**: an
  ATC worklist with findings in it, a data preview carrying both cell shapes,
  a transport listing with `?targets=true` (where ADT inserts a `tm:target`
  level the flat listing has no sign of), and a DDLX checkrun in each version.
  A reading designed without one is a guess about a shape.

- **Two patterns run through the whole migration and are worth stating once,
  in general, rather than only inside each task's own entry below.**

  **A read that used to answer `success: true` with a null body now answers
  an error.** Every migrated read-modify-write handler — a domain, a data
  element, a package, a table's metadata, and the rest — goes through
  `sequence()`, whose whole discipline is stopping at the first failed step
  and handing back that step's own answer, untouched. A failed read used to
  mean "nothing to patch, so write whatever came back" on more than one
  pre-migration handler, which is the shape `null`/empty `success: true`
  answers came from; a read step that fails now stops the chain before any
  write is attempted, and the caller sees the read's own failure — origin,
  message, and (where the strategy fills it in) the server's own T100 key —
  instead of a write silently confirming nothing happened.

  **A write that succeeded under a failed unlock now answers an error
  carrying `operation: 'succeeded'`.** Every migrated high-tier write holds
  its lock through the shared `withLock` (see the eighteen-writes entry
  below): the body runs, and the release always runs after it, on every path
  out — a refusal from the body, a throw from it, or neither. When the body
  itself succeeded but the *unlock* is refused or throws, the object's
  change is real and on the server, but the call now answers a failure
  rather than the write's own success — with `operation: 'succeeded'` on the
  error payload, and a `cleanup` field carrying what the release actually
  said, so a caller does not read "failed" and conclude nothing happened.
  This is the most arguable decision in the spec this migration implements:
  a lock left behind on an object whose new content the caller can no longer
  see as a success. Surfaces in integration runs as new failures that are
  not regressions — see the pull request for a fuller account.

- **Six unit-test tools gained the `detail` parameter, and what they answer
  changed with it.** `GetUnitTestStatus`, `GetCdsUnitTestStatus`, `GetUnitTest`,
  `GetCdsUnitTest`, `GetUnitTestResult` and `GetCdsUnitTestResult` answer a JSON
  object built from a parsed document, which is the shape `detail` exists for —
  but they had been left without it, each hardcoding a level, so an audit keyed
  on the shared projection helper could not see them.

  They split two ways, and the change is not the same for both.

  The two **status** tools read the run's status directly. They used to answer
  `success`, the run id, a finished flag, and the whole parse as `run_status`,
  at every level. Now `terse` answers the run id, the finished flag and
  `run_status` as the status string itself — `"FINISHED"` rather than the parsed
  document; `full` answers the bare parse, without the surrounding envelope; and
  `raw` answers the wire document.

  The four **polling** tools go through the shared run poller. They used to
  answer the parse as `run_status` and, as `run_result`, the reading object
  itself with the wire document inside it. Now `terse` and `full` answer the
  parse in both fields and `raw` answers the wire text.

  **Named fields did move**, so a caller reading one is not automatically safe:
  `success` is gone from both status tools at every level, `run_status` is a
  string rather than an object at `terse`, and at `full` and `raw` the status
  tools answer a document with no named fields at all.

  No test pinned the old shapes, which is why this is recorded here rather than
  discovered by one.

- **A compiler-pinned ledger of the eighteen `adt-clients` legacy-class
  members that ignore what a caller passes them, and what it found (#207,
  #208).**

  `AdtClientLegacy` (BASIS < 7.50) substitutes four classes —
  `AdtPackageLegacy`, `AdtUnitTestLegacy`, `AdtRequestLegacy`,
  `AdtUtilsLegacy` — whose overridden members ignore arguments a caller
  passes them, because the factory that returns them is typed as the modern
  class: the compiler cannot see the mismatch, so nothing before this caught
  it. Not all eighteen drop the same thing, and calling all of it "the
  failure strategy" overstates nine of them: nine genuinely drop `analyse`,
  the caller-supplied failure verdict modern accepts and legacy ignores
  (five of `AdtPackageLegacy`'s six members — `create`/`readMetadata`/
  `validate`/`updateMetadata`/`delete`; four of `AdtRequestLegacy`'s five —
  `create`/`readMetadata`/`updateMetadata`/`delete`). The other nine never
  accepted `analyse` on modern either: `AdtPackage` has no public `read`
  member at all (it implements metadata-readable, not readable, so legacy's
  `read` override is dead code from the type's perspective, not a dropped
  strategy); `AdtRequest`'s `list` takes `IListTransportsOptions`, one
  `configUri` field and never an `analyse`; `AdtUnitTest`'s `run`/
  `getStatus`/`getResult` (three) and `AdtUtils`'s `activateObjectsGroup`/
  `getTableColumns`/`getTableContents`/`getSqlQuery` (four) never declared
  one either. What legacy drops on those nine is something else instead — a
  positional argument, a run identifier, a table name — a different failure
  mode.
  `legacyExposure()`/`legacyEnabledHandlers()` (`scripts/lib/analyseOmissions.ts`)
  resolve every handler legacy is offered (144 of 326) through the
  compiler's own type checker — not a syntax walk of specific call shapes,
  so a receiver reached through a shared helper, a destructured binding, or
  an awaited factory is seen the same as a direct chain — and name the exact
  `(handler, factory, member)` pairs that land on one, pinned by
  `tests/fixtures/legacy-handlers.json` and
  `tests/fixtures/legacy-exposure.json` and asserted in
  `src/__tests__/unit/legacyExposure.test.ts`.

  Sixteen pairs across thirteen files remain, and none can be moved to a
  sibling member that does accept a strategy: `AdtPackageLegacy` refuses
  every package operation (`create`/`read`/`readMetadata`/`validate`/
  `updateMetadata`/`delete`) unconditionally, before any request is made, so
  `GetPackage`, `ReadPackage`, `UpdatePackageLow` and `DeletePackageLow`
  always answer a clean `UNSUPPORTED_OPERATION` refusal on legacy — no
  masking risk, but the operation reaches nothing, and their descriptions now
  say so. `getUtils().activateObjectsGroup` (`ActivateObjectLow`'s
  multi-object path) never accepted a strategy on modern either — tracked
  already in #200, now cross-referenced from #207. Each affected tool's
  description states the limitation and the tracking issue.

  A second, separate ledger — `legacyThrows()`, pinned by
  `tests/fixtures/legacy-throws.json` — names every handler that reaches a
  factory `AdtClientLegacy` declares *never available*
  (`getDomain`/`getDataElement`/`getStructure`/`getTable`/`getCdsUnitTest`/…):
  the no-arg overload throws synchronously there, rather than answering a
  failure. Five tools declared `legacy` in `available_in` and reached one of
  these with no disclosure and no guard — `CreateCdsUnitTest`,
  `GetCdsUnitTest`, `GetCdsUnitTestResult`, `GetCdsUnitTestStatus`
  (`getCdsUnitTest()`) and `GetStructuresList` (`getStructure()`/`getTable()`)
  — and in three of the four CDS handlers the call sat before `answer()`'s
  callback with nothing catching it, so the throw would have escaped as an
  unhandled rejection rather than a tool error. All five now guard with a new
  `isLegacyConnection()` (`src/lib/utils.ts`) and refuse with a message
  before making any call, tested the way the program family's cloud guard
  is (`src/__tests__/unit/legacyThrowingFactoryGuards.test.ts`): refuses and
  never reaches the factory on legacy, reaches it on every other system.
  `ActivateObjectLow`/`DeleteObjectLow` also reach several of these factories
  for specific object types (`getDomain`/`getDataElement`/`getStructure`/
  `getTable`/`getBehaviorDefinition`/`getMetadataExtension`), but only when a
  caller names that type through the generic dispatcher; recorded in
  `legacy-throws.json`, not guarded here.

  Building the ledger surfaced a third, more severe defect (#208, not fixed
  here — out of this ledger's scope): on a legacy system, `RunUnitTest`,
  `CreateUnitTest` and `RunClassUnitTestsLow` answer their run's result
  *synchronously*, but `AdtClientLegacy.getUnitTest()` returns a **new
  instance every time it is called — even on the same client** — and the
  synchronous result is cached on that instance, not on the client or the
  connection. So the client that answers `GetUnitTest`, `GetUnitTestStatus`,
  `GetUnitTestResult`, `GetClassUnitTestStatusLow` and
  `GetClassUnitTestResultLow` afterwards has no memory of the run and always
  refuses, regardless of whether it passed, failed, or errored — reusing the
  client across calls would not fix this; the factory call itself would
  still need to be the same one. Verified by construction against the
  installed `@mcp-abap-adt/adt-clients` package with a stub connection, no
  live SAP system needed: the *same* `AdtClientLegacy` instance, asked for
  `getUnitTest()` twice, answers the refusal from the second call even
  though nothing about the client changed. All eight affected tool
  descriptions (the five named above plus `RunUnitTest`, `CreateUnitTest`
  and `RunClassUnitTestsLow` themselves) now disclose this; the fix itself
  needs a design decision (embed the full result in the run tools' own
  answer on legacy, or cache the factory's own returned instance rather than
  the client) tracked in #208.

- **The eighteen high-tier writes that hold a lock now release it through one
  shared `withLock`, and three genuine behaviour changes survive that
  migration.**

  `CreateStructure`'s syntax check now gates the answer; before, a genuine
  check failure was `logger.warn`'d only — the create still answered success
  and still went on to activate a structure with a known syntax problem. A
  refused check now fails the call, the same as every other check in this
  migration (`analyseCheck`, same as `CreateDomain`/`CreateDataElement`/
  `CreateBehaviorDefinition`/`CreateMetadataExtension` already had).

  `UpdateDdl`, `UpdateInterface`, `UpdateProgram`, `UpdateServiceDefinition`,
  `UpdateStructure` and `UpdateTable` no longer carry an `activation_warnings`
  array in their terse (default) answer — the `chkl:messages` parse that array
  came from still happens, but only `detail: 'full'` or `detail: 'raw'` on the
  activation reads it now. Terse writes answer the literal string `SUCCESS`
  or a failure payload uniformly across every write tool in this migration;
  keeping one family's warnings in the terse channel while every other write
  tool's terse answer carries none would have been the inconsistency, not the
  fix.

  Everything else that changed shape during the underlying `withLock`
  migration and still holds after review: the long-polling wait for write
  visibility is restored, in its pre-migration position, on every handler
  that had one. The pre-write syntax check on `UpdateClass`, `UpdateDdl`,
  `UpdateInterface`, `UpdateProgram`, `UpdateStructure` and `UpdateTable` is
  restored too, gated by `activate` exactly as before — it runs only when
  `activate` is set, and a refusal there stops the write. No handler
  restores a *post*-unlock check: the pre-migration one existed only on
  these same six, its own `catch` never rethrew, and it is dropped rather
  than restored — every check in this migration now carries the check
  strategy, so a refusal is reported the way every other refusal is, and a
  check that could never have changed the answer is not worth the round
  trip. `config.packageName` is no longer sent on `UpdateDomain`/
  `CreateDomain`/`UpdateDataElement`/`CreateDataElement`'s metadata write —
  the shipped wire function never read it. `CreateStructure` no longer
  holds a lock while it creates — nothing between `create` and `check` ever
  wrote through it.

- **`ActivateObjectLow` (multi-object activation) now answers acceptance, not
  a verdict.** Activating a single object still reads a real pass/fail
  straight from ADT. Activating more than one object at once — or one object
  of a type this tool has no dedicated family for — goes through group
  activation, and ADT's answer there has always meant "the request was
  accepted and a run was queued," not "activation finished." The tool now
  says so explicitly: `accepted` (from whether a run id came back), `run_id`,
  and `activated: null` (there is no verdict on this path — acceptance is
  not completion). It does not wait for the run. To learn what actually
  happened, call `GetInactiveObjects` afterwards — an object still listed
  there did not activate — keeping in mind that a check made immediately
  after acceptance can still show an object as inactive that goes on to
  activate a moment later, since the run has not necessarily finished yet.

  Separately, and left open: group activation cannot judge a refusal the way
  every other write path in this migration now does — `activateObjectsGroup`
  accepts no error strategy at all, so a refusal ADT embeds in its answer is
  not caught on this path. Tracked as issue #200 in
  `@mcp-abap-adt/adt-clients` (giving the member the `<E extends IAdtError>`
  shape every sibling member already has); not fixed by this change.

- **`RuntimeRunClass` and `RuntimeRunClassWithProfiling` now find a profiled
  run's trace themselves, and two fields they used to answer are gone.**
  adt-clients 19 split the old composite `runWithProfiling` into
  `scheduleTrace` + `runWithProfiler`, neither of which waits for a trace or
  answers a `traceId` — a run only schedules and executes, and reading a
  trace is `IProfiler.list()`/`read()`, whenever the caller is ready. Both
  tools still advertise `trace_id`, `max_trace_attempts` and
  `trace_retry_delay_ms`, so this repository now composes what the library
  no longer does: it snapshots the profiler feed before scheduling, runs,
  then polls the feed for an id that was not in the snapshot — by set
  difference, ordered by the library's own `compareRecordedAt` (never by
  feed position, and never by sorting `recordedAt` as a string, both of
  which pick the wrong trace on a real feed). `max_trace_attempts` and
  `trace_retry_delay_ms` keep bounding that search exactly as before. A run
  that finishes before its trace is written still answers success, with
  `trace_id` absent rather than fabricated — poll `RuntimeListProfilerTraceFiles`
  or `RuntimeAnalyzeProfilerTrace` afterwards in that case.

  `trace_lookup_uris` is now accepted and ignored: adt-clients 19's
  `IProfilerListOptions` is `{ user?: string }`, the whole interface, so
  there is nowhere left to put a URI — the profiler feed is one endpoint,
  not one per lookup URI.

  `run_status` and `trace_requests_status` are gone from both tools' answers
  and cannot come back under any of the three options considered: `run` and
  `runWithProfiler` answer `IAdtResponse<string>` and `ClassExecutor` takes
  no result strategy in its constructor, so there is no transport envelope
  left to read a status from.

- **`RuntimeRunProgram` and `RuntimeRunProgramWithProfiling` (Task 23) no
  longer answer `run_status`, and `RuntimeRunProgramWithProfiling` gained an
  `output` field it never had before — neither was documented at the time.**
  `ProgramExecutor.run()`/`runWithProfiler()` answer `IAdtResponse<string>`
  with no transport envelope to read a status from, the same reason the class
  tools above lost it; `run_status` is gone from `RuntimeRunProgram`'s
  non-profiled answer, its profiled answer, and
  `RuntimeRunProgramWithProfiling`'s answer — three answers across the two
  tools. Unlike the class tools, the program tools never had
  `max_trace_attempts`, `trace_retry_delay_ms`, `trace_lookup_uris` or a
  `trace_id` to begin with (program execution has always been
  fire-and-forget; a trace is located afterwards via
  `RuntimeListProfilerTraceFiles`), so none of those were removed.
  `RuntimeRunProgramWithProfiling` is deprecated and, by the rule this
  repository otherwise follows (a deprecated tool gains no field — applied
  correctly to `RuntimeRunClassWithProfiling` above), should not have started
  answering `output`. Recorded here rather than fixed by this entry.

- **The rest of the profiler/dump/feed readers (Task 25) lose the same
  transport fields the class/program runners above lost, and two of them
  answer a genuinely different shape.**

  `RuntimeListProfilerTraceFiles` used to hand `response.data` — the raw feed
  XML — to a hand-rolled parser and answer `{success, status, payload:
  <whatever that parse produced>}`. `IProfiler.list()` answers
  `IAdtResponse<IAbapTraceEntry[]>` now — already the parsed entries, with
  named fields (`id`, `recordedAt`, `user`, `objectName`, `state`,
  `expiresAt`, `system`, `client`, `host`, `size`, `runtime`/`runtimeABAP`/
  `runtimeSystem`/`runtimeDatabase`, `isAggregated`, `amdpFileSize`) — so the
  tool now answers `{success, count, entries: IAbapTraceEntry[]}` instead,
  and drops the `status` field along with it (see below — it is not only the
  three tools originally named here). **What that costs a caller:** the old
  hand-rolled parse of the raw Atom feed carried whatever the document had —
  each entry's own `<atom:title>` and its `<atom:link>` navigation hrefs (to
  the trace's hitlist/statements/dbAccesses views and its delete link), and
  the feed's own metadata. `IAbapTraceEntry` is a curated, measured field
  list and carries none of that; a consumer that read those fields off the
  old freeform payload has nothing left to read them from.

  `RuntimeGetProfilerTraceData` and `RuntimeAnalyzeProfilerTrace` read the
  same view differently too: `Profiler.getHitList`/`getStatements`/
  `getDbAccesses` are gone (`IProfiler` composes `ITraceReading` since
  31.0.0 — one `read(traceId, view, options)` over three named views
  instead), and each view already answers its own typed, parsed shape
  (`IAbapTraceHitList`'s `entries`, `IAbapTraceStatements`'s `statements`,
  `IAbapTraceDbAccesses`'s `accesses`) rather than the free-form
  attribute-prefixed object the old hand-rolled XML parser produced. Both
  tools' `payload` field now carries that typed shape. **What that costs a
  caller, same as `RuntimeListProfilerTraceFiles` above:** the old
  hand-rolled parse turned every attribute and element the raw XML document
  carried into JSON; `IAbapTraceHitList`/`IAbapTraceStatements`/
  `IAbapTraceDbAccesses` are curated, measured field lists too (each one
  says so in its own doc in `adt-clients`' `runtime/traces/types.d.ts`), not
  the whole document — a consumer reading a field the old freeform payload
  had that one of these three types does not name has nothing left to read
  it from. `RuntimeAnalyzeProfilerTrace`'s `summary` (`total_records`/
  `top_records`) now reads the view's own named collection and ranks by
  that collection's real numeric field (`grossTime.time` for
  `hitlist`/`statements`, `accessTime.total` for `db_accesses`) — a
  fix-round-1 correction: the first pass walked the whole typed document for
  "anything with a number on it", which counted each row's own timing
  sub-object as a second row and ranked against a fixed list of key names
  (`'runtime'`, `'calls'`, `'hits'`, …) that do not exist on any of the
  three typed shapes, so `top_records` was document order with roughly half
  its slots taken by timing objects rather than real entries.

  `RuntimeListProfilerTraceFiles`, `RuntimeGetDumpById`,
  `RuntimeGetProfilerTraceData`, `RuntimeAnalyzeProfilerTrace` and
  `RuntimeCreateProfilerTraceParameters` all drop the `status` field they
  used to answer (the HTTP status of the underlying request) —
  `IAdtResponse` carries no transport envelope to read it from any more, the
  same reason the class/program runners above lost `run_status`.

  `RuntimeCreateProfilerTraceParameters` also changes mechanism:
  `Profiler.createParameters()` is gone (`IProfiler` no longer composes
  `ITraceScheduling` as of 19.0.0 — scheduling a measurement moved onto
  `IClassExecutor`/`IProgramExecutor`, the same `scheduleTrace` member
  `RuntimeRunClassWithProfiling` already calls), now reached through
  `AdtExecutor.getClassExecutor().scheduleTrace(...)`. `profiler_id` is
  still answered; `status` is not (see the paragraph above — this is one of
  the five, not an exception to it).

  `RuntimeGetGatewayErrorLog`'s `error_url` branch was silently wrong before
  this task touched it: the pre-19 code handed the whole envelope object to
  `error:` with nothing unwrapping it, which — once `gatewayErrorDetail()`
  started answering `IAdtResponse<T>` instead of `T` directly — would have
  serialised as `{"ok":true}` (its `getResult`/`getError` methods dropped by
  `JSON.stringify`) rather than the actual detail document. No `tsc` error
  ever named this, because nothing in the old code read a field off the
  envelope that `IAdtResponse` didn't have. Fixed as part of this task's
  pass over the same file for its one genuine compile error
  (`errors.length`).

  `RuntimeListFeeds`'s `variants` `feed_type` now refuses locally rather than
  calling the library at all: `IFeedRepository.variants()` gained a required
  `category` argument as of 19.0.0 (ADT's own endpoint always required one on
  the wire; the type simply did not say so before), and the frozen tool
  surface has no parameter this branch could take a real category from. A
  fix-round-1 correction: the first pass sent `category=''`, reasoning that
  an empty category reaches "the same refusal" a categoryless call always
  did — but the pre-19 wire sent no `category` parameter at all, and the
  19.0.0 wire always appends one, so `category=''` is a request nobody has
  measured, not a preserved behaviour. This `feed_type` now answers a local
  error explaining why, instead of guessing at what an unmeasured request
  would do.

  `GetPackageTree` (Task 25) wording: its pre-check for whether the target
  package can be read now says "could not be read" rather than "not found"
  for every refusal — a fix-round-1 correction. The pre-migration code
  branched on the wire status (404 said "not found"; anything else rethrew
  the original error unworded); `readMetadata`'s default error strategy
  carries no status/code to branch on the same way, and the first pass here
  said "not found" for every refusal regardless of cause (a lock, a
  permission failure, a connection error), which is wrong for all but one of
  them.

  `handleGetClassUnitTestResult`/`handleGetClassUnitTestStatus` — a
  fix-round-1 correction, not a shape change: the first pass at these two
  Task-14-carve-out files cast the answer `as AxiosResponse`, believing
  `getUnitTest()`'s members still answered the pre-19 transport frame. They
  do not — `ITestRunInformation` already declares them `IAdtResponse<T>`, and
  the shipped class implements exactly that. `IAdtResponse` has no `.data`,
  so both tools answered success with empty content regardless of `.ok` —
  a refusal reported as success. Both now unwrap through `answer()`; neither
  tool's answer shape changes for a caller once the masking is removed. A
  fix-round-2 correction on top of that: fix round 1 dropped the outer
  `try`/`catch` both handlers had before it, so a thrown error from
  `createAdtClient`/`restoreSessionInConnection` (unreachable through the
  server, which always calls a handler inside its own guard, but reachable
  from a direct caller — a soft-mode integration test, or an embedder) would
  reject the returned promise instead of answering an error result. Restored.

- **`ListTransports` asks which saved search to run.** A transport listing is
  a saved search: `list()` takes a `configUri`, and when it is not given one
  it resolves a configuration itself — a second request, behind a `protected`
  member, whose answer no strategy of ours could read. On a system holding
  several saved searches that resolver throws, telling the caller to pass a
  `configUri` — which this tool has no parameter for and is not getting one.

  Fixed where it belonged: `adt-clients` **19.1.0** answers
  `getRequest().searchConfigurations(options)`, one request with the caller's
  `analyse` over it. This handler asks, then lists with what it was given. The
  request count is unchanged for the ordinary one-configuration system; what
  changed is that both requests carry a strategy, and that a system with
  several is **searched rather than refused** — each of them, merged, capped
  at five, reported as `searched_configurations` and `configurations_capped`.
  A system with no saved search at all gets a sentence naming the endpoint
  that answered none, instead of a resolver's internal error.

  A new `searchConfigurations` slot came with that release, and
  `READING_BY_SLOT` declares a reading for it — the ratchet that exists so a
  slot adt-clients adds arrives in the table rather than unshaped at a call
  site is what caught it.

- **An activation with nothing to activate is a success, and says so.** SAP
  answers `POST /activation` with `activationExecuted="false"`,
  `generationExecuted="true"` and no `msg` at all when the object is already
  active — activating a class twice, or a function group straight after
  creating one, since a function group is created active
  (`adtcore:version="active"` before anything is activated). Every such call
  used to answer an error.

  The verdict was wrong in `@mcp-abap-adt/adt-strategies`, and it was fixed
  there: **0.2.0** carries the reading and the corpus case that proves it
  (`activation-nothing-to-activate`). This repository ran its own narrowing
  strategy in the meantime, with a test asserting that the package still
  disagreed so the day it stopped would be a red test rather than a
  discovery — that test went red on the upgrade, and the local module is
  gone. All 46 handlers are back on the package's `analyseActivation`.

  What stays here is the consumer's half: a caller sees `activated: false`
  with `nothing_to_activate: true` beside it, rather than a bare `false`
  under a success.

- **`GetNodeStructureLow` no longer reports an error for a node that is
  simply empty.** The migration added a guard for the one ambiguity the
  corpus captures: `/repository/nodestructure` answers HTTP 200 with zero
  bytes both for a package that does not exist and for one that exists and
  holds nothing, and the two fixtures are byte-for-byte identical. For a
  `DEVC/K` parent the handler still pays one extra `readMetadata` round trip
  to tell those apart, and still forwards the package's own refusal when the
  package is gone. For every other parent type it used to throw, on the
  grounds that no fixture settled the question — which made an ordinary
  request answer `client_threw`. It is settled now: `CL_ABAP_CHAR_UTILITIES`,
  a standard SAP class, answers `CLAS/OC` node `0000` with zero bytes on a
  live system, so outside the package case a blank body is an empty node and
  is answered as one.

## [10.2.0] - 2026-09-15

### Added

- **On ABAP Cloud, a request without a responsible person or master system
  gets them from the system.** 10.1.0 let a host scope both per request, but a
  host that does not know them for a cloud destination had to look them up
  itself — a second adt-clients import and a second connection type to keep in
  step. The library now does it.

  Every tool call — through `EmbeddableMcpServer`/`BaseMcpServer`, a handler
  group registered on a server, or the handlers `HandlerExporter.getHandlerEntries()`
  returns — runs inside the new `withResolvedSystemContext`. When the call's
  effective context lacks `responsible` or `masterSystem` and the connection is
  to ABAP Cloud, it asks the system (`systeminformation`) and fills only what
  is missing: the user name as responsible, the system id as master system.
  On-premise it does nothing. There is one lookup per connection, and only when
  a request actually lacks a value; concurrent calls share it, and a lookup
  that throws never fails the call.

  "Lacks a value" means the key is absent. A request scope that carries
  `responsible` as `undefined` has said this request has no responsible, and
  that answer stands — the same rule 10.1.0 established.

  A lookup that answers nothing is cached as nothing for that connection: the
  system-information call swallows its own errors and answers null, so a
  timeout and a system with nothing to give are indistinguishable from here.
  Only a lookup that throws outright is retried.

  Opt out with `systemContextResolver: null` on `EmbeddableMcpServer` or
  `HandlerExporter`, or pass your own resolver. A handler group registering
  itself directly uses the default resolver and has no opt-out yet. `withResolvedSystemContext`,
  `defaultSystemContextResolver` and the `SystemContextResolver` type are
  exported from `@mcp-abap-adt/lib/request-context`.

  Not breaking: a value the request scope or the process context carries still
  wins, and the wrapped handlers keep their arity, so an embedder that picks
  `handler(context, args)` or `handler(args)` by `handler.length` is unaffected.
  `@mcp-abap-adt/core` is unchanged and stays at 10.0.1.

## [10.1.0] - 2026-09-15

### Added

- **The responsible person and master system can be set per request.** Until
  now only the master language was request-scoped (#110). `responsible` and
  `masterSystem` lived in the process-wide system context, which is right for
  one MCP session per process and wrong for a host that serves several SAP
  users side by side: every concurrent create used whichever user wrote the
  cache last.

  `RequestContext` now carries both. Inside `runWithRequestContext`, a key the
  scope carries — even as `undefined` — decides for that request; a key it does
  not carry leaves the process value in charge. `createAdtClient`,
  `ListTransports`' default user and `getSystemInformation()` all read through
  the new `getEffectiveSystemContext()`, so they agree.

  ```typescript
  import { runWithRequestContext } from '@mcp-abap-adt/lib/request-context';

  await runWithRequestContext({ responsible: 'JSMITH' }, () => handle());
  ```

  Not breaking: outside a scope nothing changes, and a scope that carries only
  the language keeps the responsible resolved from the environment or the
  system, exactly as before. `@mcp-abap-adt/core` is unchanged and stays at
  10.0.1.

## [10.0.1] - 2026-09-11

### Fixed

- **Types resolve for every exported subpath, not just two of them.** The split
  renamed `./server` to `./embeddable` and added `/config`, `/auth`, `/logger`
  and `/request-context`. `exports` was updated; `typesVersions` was not, so it
  still pointed `server` at a `dist/server` the build no longer produces and
  named none of the new entries.

  This is invisible on modern resolution, where TypeScript reads `exports`. On
  the classic `moduleResolution: "node"` — which a great deal of CAP and Node
  tooling still uses — TypeScript reads `typesVersions` instead, so 10.0.0
  offered types for `handlers` and `utils` and for nothing else. A consumer
  importing `EmbeddableMcpServer`, the entry point the release was about, had to
  add a `paths` override to see its types. Runtime was never affected.

  `typesVersions` is now generated from `exports` and matches it entry for
  entry, in both packages.

- **A test holds the two maps together.** Nothing here would have caught the
  drift, because everything in this repository imports by relative path.
  `src/__tests__/unit/packageEntryPoints.test.ts` asserts that every exported
  subpath is named in `typesVersions`, that both point at the same file, and
  that every declared entry point exists after a build. Confirmed to fail
  against the 10.0.0 manifest before being committed alongside the fix.


## [10.0.0] - 2026-09-11

### Licence

- **Two packages now, under two licences.** The project ships a library and a
  server, and licensing them together forced the stricter of the two onto both.
  A network service embedding the ADT tools took on AGPL-style obligations
  because the same tarball also carried a launcher it never ran.

  | Package | Licence | What it is |
  |---|---|---|
  | `@mcp-abap-adt/lib` | `Apache-2.0` | handlers, registries and the embeddable MCP server — no transport |
  | `@mcp-abap-adt/core` | `AGPL-3.0-only` | stdio, SSE and streamable HTTP, the launcher, TLS and the `mcp-abap-adt` CLI |

  Installing the library never puts the server in your dependency tree. That is
  the whole point of the split.

  9.x was `GPL-3.0-only` and 8.13.0 and earlier were MIT; both stay as published,
  because a licence change is not retroactive. `CONTRIBUTORS.md` carries the full
  account of why each change was lawful.

  **Other terms remain possible.** Apache-2.0 is what the library is offered
  under publicly, not the only way it may be offered. Every inbound contribution
  so far arrived under MIT or Apache-2.0, both of which grant the right to
  sublicense, so the copyright holder can still offer the same code separately
  to a party who needs different terms. Nobody loses what they already received.
  `CONTRIBUTORS.md` records the three conditions that keep that open — chiefly
  that no code from the LGPL packages underneath is ever pasted into this tree.

  **The four libraries underneath stay `LGPL-3.0-only`** — `adt-clients`,
  `connection`, `interfaces` and `logger` — and the library links all four at
  runtime. Their terms travel with any distribution regardless of the notice on
  this repository, so plan against those, not against this line.

### Changed

- **BREAKING: `@mcp-abap-adt/core` is the standalone server and nothing else.**
  Everything a consumer imported from it moved to `@mcp-abap-adt/lib`. The CLI,
  the transports and `npm install -g @mcp-abap-adt/core` are unchanged.

  | Before | After |
  |---|---|
  | `@mcp-abap-adt/core/handlers` | `@mcp-abap-adt/lib/handlers` |
  | `@mcp-abap-adt/core/utils` | `@mcp-abap-adt/lib/utils` |
  | `@mcp-abap-adt/core/server` | `@mcp-abap-adt/lib/embeddable` |

  Four subpaths are new, for what the server needed and a consumer may want:
  `/config`, `/auth`, `/logger` and `/request-context`. The library's root entry
  works for the first time (see Fixed).

- **No MCP tool changed.** No tool was added, removed or renamed, no schema
  moved, and no handler behaviour is different. This release is the licence
  boundary and the packaging that expresses it.

- **`src/server` is `src/embeddable`**, so the source tree says which licence a
  file is under. Internal only; nothing importable moved because of it.

- **The library's version line continues at 10.0.0** rather than restarting at
  1.0.0. It is the same codebase under a new name, and a continuous line is
  easier to reason about than two.

### Fixed

- **The package's own root entry resolves.** `main` pointed at `dist/index.js`
  and no `src/index.ts` existed, so `require('@mcp-abap-adt/core')` had never
  worked — only the subpaths did. `@mcp-abap-adt/lib` has a barrel.

- **`express` and `dotenv` are real dependencies of the server.** Both are
  imported at the top of `SseServer`, `StreamableHttpServer` and `launcher`, and
  both were listed only under `devDependencies`, so a published install had
  nothing to start an HTTP or SSE transport with.

### Migration

A consumer on 9.x that only ran the server has nothing to do: install
`@mcp-abap-adt/core@10` and the CLI behaves as before.

A consumer that imported from the package changes two things — the dependency
and the specifiers:

```diff
-  "@mcp-abap-adt/core": "^9.0.0"
+  "@mcp-abap-adt/lib": "^10.0.0"
```
```diff
-import { HandlerExporter } from '@mcp-abap-adt/core/handlers';
-import { setSystemContext } from '@mcp-abap-adt/core/utils';
-import { EmbeddableMcpServer } from '@mcp-abap-adt/core/server';
+import { HandlerExporter } from '@mcp-abap-adt/lib/handlers';
+import { setSystemContext } from '@mcp-abap-adt/lib/utils';
+import { EmbeddableMcpServer } from '@mcp-abap-adt/lib/embeddable';
```

Nothing else changes: the exported names, their signatures and their behaviour
are the same objects from the same code. If you were embedding, dropping
`@mcp-abap-adt/core` is the point — it is what takes the AGPL server out of your
dependency tree.


## [9.0.0] - 2026-09-03

### Licence

- **This tool is now `GPL-3.0-only`.** It was MIT up to and including 8.13.0, and
  those versions stay MIT — a licence change is not retroactive.

  A finished tool rather than a library to build on, so it takes the full GPL
  rather than the LGPL its own dependencies carry: running it and using it on your
  own data carries no conditions, while distributing it — or a modified version —
  means passing on the same freedoms, source included.

  Copyright © 2025–2026 Oleksii Kyslytsia.


### Changed
- **Migrated to `@mcp-abap-adt/adt-clients` `^10.1.0` and `@mcp-abap-adt/interfaces` `^13.1.0`** (from `^8.0.0` / `^11.3.0`), plus `auth-providers` `^1.2.0`, `auth-broker` `^1.0.8` and `connection` `^1.10.2`. Two adt-clients majors are crossed; no MCP tool was added, removed or renamed, and no tool schema changed.
  - **Config, state and shared types are imported from `interfaces` instead of `adt-clients`**, which stopped re-exporting them — 22 handler modules. Two were also renamed: `ObjectReference` → `IObjectReference`, `SearchObjectsParams` → `ISearchObjectsParams`.
  - **A package contents item exposes `type`, not `adtType`** (interfaces 13 unified the shape as `IAdtObjectHit`). `PackageContentItem` in `lib/search-source/packageEnumerator.ts` is now an alias of `IPackageContentItem` rather than a hand-maintained copy, so it cannot drift again.
  - **`UpdateUnitTest` and `DeleteUnitTest` refuse locally instead of asking the server.** ADT exposes no resource for updating or deleting a *test run*; the client method these handlers called threw that refusal from the inside, and adt-clients 9.0.0 dropped it from the declared contract. The tools are unchanged in name, schema and outcome — their descriptions already said "will return an error" — they simply no longer make a round trip to be told no.
  - **`UpdateCdsUnitTest` and `DeleteCdsUnitTest` keep working through a narrow, documented cast.** These are real operations — update writes the local test class source, delete removes the global class, both implemented by `AdtCdsUnitTest` — but `getCdsUnitTest()` now returns a capability set that omits them, and the class is not exported. `CdsUnitTestWrites` describes exactly the two methods the class declares; it should be deleted once the accessor's type covers them.

### Fixed
- **Removed two NUL bytes committed inside a template literal** in `lib/search-source/packageEnumerator.ts`, where the dedup key's separators were `\0` instead of spaces. Harmless at runtime — a NUL separates as well as a space — but it made the file register as binary, so `grep` reported "binary file matches" and skipped it instead of showing the line.
- **`ListTransports` no longer reports an empty list while the user owns transport requests.** The tool returned `{"success": true, "count": 0, "transports": []}` for every input — any user, any `modifiable_only` — on a system where the queried user owned 55 modifiable requests, while `GetSqlQuery` against `E070` and `GetTransport` on the same connection both returned the data. The endpoint negotiates `application/vnd.sap.adt.transportorganizertree.v1+xml`, a *tree*: requests sit under status containers one level below the category (`tm:root > tm:workbench > tm:modifiable > tm:request`), `tm:workbench` repeats once per transport target, and there is a parallel `tm:customizing` branch. The parser looked for `tm:request` only directly under the root or directly under `tm:workbench`, so every lookup missed and the list came back empty — silently, with `success: true`. Requests are now collected from anywhere in the tree (the flatter shapes keep working), deduplicated by request number, and a request with no `tm:status` inherits the status of its container. `modifiable_only` is additionally enforced client-side, because the tree carries released requests too and it is not established that the endpoint honours the `status` query parameter. Unit-tested against a reconstructed tree payload; `scripts/probe-transport-list.ts` dumps the raw payload from a real system so the fixture can be replaced with a capture. ([#168](https://github.com/fr0ster/mcp-abap-adt/issues/168))

### Added
- **Diagnostic script `scripts/probe-transport-list.ts`** — dumps the raw `/sap/bc/adt/cts/transportrequests` payload for a given user and env file, so the transport-list parser can be checked against the shape a system actually returns.

### Security
- **`npm audit` is back to 0.** Four advisories had accumulated in production dependencies since 8.12.1 — `js-yaml` (GHSA-5p4m-2wfm-xmqj, high), `ip-address` via `express-rate-limit` (high), `fast-uri` via the MCP SDK's `ajv` (high) and `hono` via the MCP SDK (moderate) — enough to fail CI's `npm audit --omit=dev --audit-level=high` gate on `main` as well, independently of this migration. All four resolved in-range: `npm audit fix` without `--force`, touching only `package-lock.json`. No `overrides` entry and no direct-dependency range change was needed.

### Notes
- adt-clients 10.1.0 changes one path that used to "succeed": an update passing `super_package` for a root package changed nothing and reported success, and now actually moves the package. A caller of `UpdatePackage` relying on the old no-op will see a real move.

## [8.13.0] - 2026-07-24

### Fixed
- **Tool failures now reach the client as a plain message, with no service prefixes.** Previously a failed tool call arrived prefixed with `MCP error -32603: ` — and in the worst case double-wrapped as `MCP error -32603: ADT error: McpError: MCP error -32602: …`, with the truthful `-32602` (invalid arguments) overwritten by a generic `-32603`. Multi-item `content` was also collapsed into a single string on the error path. Root causes removed across five layers: `return_error` no longer prepends `Error: `; `BaseMcpServer` and `BaseHandlerGroup` return the `{ isError: true, content }` result instead of throwing `McpError` (which the SDK re-prefixes); 87 handler-level `throw new McpError` and `ADT error:` sites were routed through `return_error` (74 + 13); and the `McpError` symbol is now barred from `src/` except a single backward-compatibility re-export in `lib/utils.ts`, enforced by a static AST test that forbids every import and use of it elsewhere. Helper functions that feed a success payload keep throwing (a local `Error` type) so an error can never surface as `{ success: true }`. A custom/external handler group that throws the SDK's `McpError` is also handled: `return_error` strips the `MCP error -N: ` prefix at the boundary. Argument-validation errors keep their `MCP error -32602: ` prefix by design — the SDK raises those before our code runs, that code is correct, and they never reach `return_error`. Verified end to end against a live trial system. ([#155](https://github.com/fr0ster/mcp-abap-adt/issues/155))

## [8.12.1] - 2026-07-22

### Security
- **Cleared the two remaining moderate `@hono/node-server` advisories (GHSA-frvp-7c67-39w9) via an npm `override`.** `@hono/node-server` is a transitive dependency of `@modelcontextprotocol/sdk` (pulled in by the Streamable HTTP transport); even the latest SDK (1.29.0) still pins `^1.19.9`, so there is no in-range fix and `npm audit fix --force` would *downgrade* the SDK to 1.24.3. Pinning `@hono/node-server` to `^2.0.5` via `overrides` resolves 2.0.11 and takes `npm audit` to **0 vulnerabilities**. Safe because the SDK's `streamableHttp` uses only `getRequestListener` from the package (verified present and unchanged in 2.0.11); the vulnerable `serve-static` sub-path is never imported. This deliberately reintroduces a single override (all overrides were removed in #141) — justified here because in-range resolution is impossible until the MCP SDK bumps its own hono dependency. Build, `test:check`, and the SAP-free server/transport unit tests pass unchanged.

## [8.12.0] - 2026-07-22

### Removed
- **Version-history tools are no longer advertised for non-versioned object types.** `function_group`, `domain`, `data_element` and `package` were exposed by the version tools but their adt-clients handlers' `getVersions`/`getVersionSource` have always thrown "not supported" — the calls were dead on arrival. Removed from:
  - the `object_type` enum of the generic `GetObjectVersions` / `GetObjectVersionSource` / `GetObjectVersionDiff` (they now accept only the 9 genuinely versioned types: class, program, interface, function_module, table, structure, ddl, behavior_definition, metadata_extension);
  - the per-type high-level surface — the 12 tools `Get{FunctionGroup,Domain,DataElement,Package}{Versions,VersionSource,VersionDiff}` are gone (39 → 27 per-type version tools, total tool count 365 → 353).

  Those object types remain fully supported by `LockObject` and every other tool — they are lockable, just not versioned. This surfaced from the adt-clients 8.0.0 migration below: the honest capability types turned an always-failing runtime call into a compile error. **Breaking to the tool surface** (removed enum values + removed tools) — a client that requested version history for these types received a runtime error before and now gets a schema/`Unsupported object_type` error instead.

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^8.0.0` and `@mcp-abap-adt/interfaces@^11.3.0`** (from `^7.6.0` / `^11.2.0`). adt-clients 8.0.0 is a breaking major that narrows every `AdtClient.getXxx()` return type from the fat `IAdtObject` to the honest capability composite each handler actually implements (`IAdtSourceObject`, `IAdtNonVersionedObject`, or an inline intersection); interfaces 11.3.0 adds those composites. Calling a capability a handler does not implement is now a compile error instead of a silent runtime throw — which is exactly what caught the version-tools defect above. Our direct interfaces range is bumped to `^11.3.0` to keep a single top-level interfaces version aligned with the client and re-export the current type surface.

### Security
- **Cleared two high-severity production advisories (#164).** `fast-xml-parser` 5.9.3–5.10.0 → 5.10.1 (GHSA-8r6m-32jq-jx6q, DOCTYPE entity-expansion reset) and `fast-uri` 3.0.0–3.1.3 → 3.1.4 (GHSA-v2hh-gcrm-f6hx, host confusion via backslash authority delimiter; transitive via `@modelcontextprotocol/sdk` → ajv), via `npm audit fix` (lockfile only, no `package.json` dependency edits). The CI `Security audit (production deps, high+)` gate now passes. Two remaining moderate `@hono/node-server` advisories require a breaking MCP SDK major and are tracked separately.

## [8.11.0] - 2026-07-22

### Fixed
- **Read handlers no longer mask a failed read as `success:true` + null (#159).** 17 readonly handlers (`ReadDomain`, `ReadClass`, `ReadInterface`, `ReadProgram`, `ReadTable`, `ReadStructure`, `ReadDdl`, `ReadDataElement`, `ReadFunctionGroup`, `ReadFunctionModule`, `ReadFunctionInclude`, `ReadPackage`, `ReadServiceDefinition`, `ReadServiceBinding`, `ReadMetadataExtension`, `ReadBehaviorDefinition`, `ReadBehaviorImplementation`) wrapped their `read`/`readMetadata` calls in inner `try/catch` blocks that only logged a `warn` and swallowed the error, then returned `success:true` with `source_code:null`/`metadata:null` regardless. A hard failure — expired token, network error, HTTP 5xx — or a genuinely non-existent object was thus delivered to the caller as a successful (but empty) read. The inner swallows are removed; read errors now propagate to the existing outer `catch → return_error`, so a failed read returns a structured failure (tool result `isError:true`). This is the READ-path sibling of the activation/deletion masking fixes. `GetStructuresList` was not affected — it already surfaces a root read failure via `return_error` and flags partial append issues explicitly.

## [8.10.0] - 2026-07-21

### Fixed
- **Locked/failed activations no longer report a false `success:true`.** Migrated to `@mcp-abap-adt/adt-clients@^7.6.0`, which fixes the activation-masking bug (adt-clients #79): ADT's `/sap/bc/adt/activation` returns HTTP 200 even when activation fails (object locked in another session, syntax errors), and the shared `activateObjectInSession` helper previously returned that response unchecked. Every high-level `Update*`/`Activate*` tool built on it (`UpdateDomain`, and the whole family across domain, program, table, structure, class, interface, ddl, tabletype, functionModule, functionInclude, metadataExtension, behaviorDefinition, enhancement, unitTest) therefore returned `{"success":true,"...":"updated and activated successfully"}` on a locked object. With 7.6.0 the client now throws on an explicit activation-failure signal; the handler's catch maps it to a structured `McpError` (tool result `isError:true`), so consumers can finally tell the operation failed. Fixes #154.

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^7.6.0` and `@mcp-abap-adt/interfaces@^11.2.0`** (from `^7.4.4` / `^10.0.0`). adt-clients 7.6.0 sources its public types from interfaces `^11.2.0`; bumping our direct interfaces range keeps a single top-level interfaces version aligned with the client. No handler API change.

## [8.9.0] - 2026-07-17

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^7.4.4` and `@mcp-abap-adt/interfaces@^10.0.0`** (from `^7.4.2` / `^9.2.0`). interfaces 10.0.0 is a major bump whose only breaking change is removing the no-op `source_code` field from the low-level create-params (`ICreateAccessControl/ServiceDefinition/EnhancementParams`) — source is written via the update flow. This does **not** affect us: our handlers use the high-level config types (`IServiceDefinitionConfig.sourceCode`, unchanged), not the low-level create-params. adt-clients 7.4.3 dropped the matching dead create() pass-through.
- **`CreateServiceDefinition`:** removed the now-dead `sourceCode` from the `create()` config (create makes the shell only; the body is still written by the follow-up `update()` from 8.7.1). No behavior change.

## [8.8.1] - 2026-07-16

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^7.4.2`** (from `^7.4.0`). Two correctness fixes to `update()`'s read-back: the post-update readiness poll and the final returned read now target the **inactive** version — the one the write just produced — instead of `'active'` (which 404s for a never-activated object and returns stale content for an existing one). So reading back the result of an `update()` (including the `CreateServiceDefinition` `create → update → activate` flow) now returns the freshly written source. `@mcp-abap-adt/interfaces` stays `^9.2.0`. Non-breaking; no tool contract changed.

## [8.8.0] - 2026-07-16

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^7.4.0`** (from `^7.3.1`). 7.4.0 adds a session-scoped lock registry with an `unlockAll()` safety net, which complements the uninterruptible critical sections from 8.7.0 by making orphaned locks recoverable. `@mcp-abap-adt/interfaces` stays `^9.2.0`. Non-breaking; no tool contract changed.

## [8.7.1] - 2026-07-16

### Fixed
- **`CreateServiceDefinition` created the object with an empty body.** The service-definition `create()` POST only registers the shell (metadata: name/description/package) — it does **not** persist the `define service … { … }` source, and the handler had no follow-up write step (a regression in the underlying `@mcp-abap-adt/adt-clients` create flow, which used to run create → lock → update → unlock). The handler now runs an explicit high-level `update()` (lock → write source → unlock) right after create whenever `source_code` is provided, then activates — so the service definition is created with its real body. (Root cause is in adt-clients' `AdtServiceDefinition.create()`; this handler-side fix restores correct behavior immediately.)

## [8.7.0] - 2026-07-16

### Fixed
- **Timeouts no longer leave objects locked and inactive.** A mutating tool (Create/Update/Delete) runs a stateful lock → modify → unlock chain as several separate ADT requests. On a slow system a short per-request timeout would abort one of them mid-flight; aborting the socket drops the stateful ADT session and orphans the lock handle, so the follow-up unlock has nothing to release — the object was left **locked and inactive** (whereas a normal error keeps the session alive, so unlock worked). Every high-level Create/Update/Delete handler (70 tools) is now wrapped in an **uninterruptible critical section**: `beginCriticalSection()` before it runs and `endCriticalSection()` in a `finally`, via `@mcp-abap-adt/connection` 1.10.0. While active, the connection raises the request timeout to a large ceiling (`SAP_TIMEOUT_CRITICAL`, default 600000 ms) so slow write requests run to completion instead of being interrupted. Feature-detected, so it degrades to a no-op on older connections.

### Changed
- **Migrated to `@mcp-abap-adt/connection@^1.10.0`** (from `^1.9.1`), which adds the reference-counted `beginCriticalSection()` / `endCriticalSection()` primitives used above. Non-breaking.

## [8.6.1] - 2026-07-05

### Changed
- **Declared the SAP connection environment variables in `server.json` (#142 follow-up).** The MCP Registry entry carried no `environmentVariables`, so registry-based installers (e.g. FLUJO) launched the server with no configuration — it then ran in tool-inspection-only mode and the client timed out waiting for a usable connection. `server.json` now declares the connection variables (`SAP_URL` required; `SAP_AUTH_TYPE`, `SAP_SYSTEM_TYPE` with choices/defaults; `SAP_CLIENT`, `SAP_JWT_TOKEN` (secret), `SAP_USERNAME`, `SAP_PASSWORD` (secret), `SAP_LANGUAGE`, `SAP_MASTER_SYSTEM`, `SAP_RESPONSIBLE`), so registry clients can prompt for and inject them. No code change — the server already completes the MCP handshake without env vars (verified); this only surfaces the required configuration to installers. Republished to the MCP Registry via `mcp-publisher`.

## [8.6.0] - 2026-07-05

### Added
- **Message Class (MSAG / T100) CRUD tools.** Exposes the new message-class client from `@mcp-abap-adt/adt-clients` 7.3.x as MCP tools:
  - **ReadOnly group:** `ReadMessageClass` (class header + all messages), `ReadMessageClassMessage` (one message by number).
  - **HighLevel group:** `GetMessageClass`, `CreateMessageClass`, `UpdateMessageClass`, `DeleteMessageClass`, and per-message `GetMessageClassMessage`, `CreateMessageClassMessage`, `UpdateMessageClassMessage`, `DeleteMessageClassMessage`.
  - Message classes are not activatable/versioned, so there are no Check/Activate/Versions tools for them. Transport handling matches the other CRUD objects (`transport_request` sent as `corrNr`; required for transportable packages). `available_in: ['onprem', 'cloud']`.

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^7.3.1` and `@mcp-abap-adt/interfaces@^9.2.0`** (from `^7.2.1` / `^9.1.0`). 7.3.0 adds the Message Class client (`getMessageClass()` / `getMessageClassMessage()`); 7.3.1 wires `transport_request` (`corrNr`) from config. Non-breaking for existing tools.

## [8.5.2] - 2026-07-05

### Fixed
- **`npx -y @mcp-abap-adt/core` (and any fresh install) crashed with `Cannot find module 'yaml'` (#143).** The runtime config loader (`src/lib/config/yamlConfig.ts`) imported the `yaml` package, but `yaml` was declared only in `devDependencies` — so it was absent from the published tarball and every consumer install failed at startup. Consolidated all runtime YAML parsing onto `js-yaml` (already a runtime `dependency`, via `load()`), migrated the two integration-test helpers off `yaml` as well, and **removed the `yaml` package entirely** — one YAML library instead of two, and the runtime import now resolves from a declared dependency. Added `yamlConfig` unit tests to guard it.

### Security
- **Removed all dependency `overrides` — `npm audit` is 0 without any of them.** The overrides added in 8.5.1 turned out to be crutches: a clean lockfile resolution already reaches patched versions within each maintainer's declared semver range, so forcing transitive versions (an untested parent/child combination) was both unnecessary and a maintenance liability. Dropped the entire `overrides` block (11 entries) and let the tree resolve in-range. The single dep that stayed stuck — `esbuild` (low, dev-only, pinned by `tsx@4.21` to `~0.27.0`) — was fixed the right way: by bumping the direct dev dependency we own, `tsx ^4.21.0 → ^4.22.4`, whose maintainer moved the pin to `esbuild ~0.28.0` (includes the patched `0.28.1`). No overrides remain; every fix now comes from a direct-dependency bump or in-range resolution. Verified: `npm audit` 0, `build` + `test:check` + 348 unit tests green. Dev-tooling only, not in the published tarball — no republish required.

## [8.5.1] - 2026-07-01

### Security
- **Supply-chain dependency remediation (0 shipped high/critical).** Fixed the runtime vulnerabilities at their root by migrating to `@mcp-abap-adt/adt-clients@^7.2.1` (its security release bumping `axios ^1.18.1` + `fast-xml-parser ^5.9.3`), and bumping this package's own direct deps to match: `axios ^1.14.0 → ^1.18.1`, `fast-xml-parser ^5.5.10 → ^5.9.3`, `js-yaml ^4.1.1 → ^4.3.0`. Added `overrides` to pull patched transitive deps still on vulnerable versions: `form-data ^4.0.6`, `hono ^4.12.27`, `@hono/node-server ^1.19.14`, `fast-uri ^3.1.3`, `ws ^8.21.0`, `ip-address ^10.2.0`, `qs ^6.15.3` (all within the same major — no breaking bumps). `npm audit` dropped from 57→5; the production (`--omit=dev`) tree carries no high/critical. The 5 residual advisories are dev-tooling only (MCP Inspector → `shell-quote`/`concurrently`, Jest → `js-yaml@3`, `tsx` → `esbuild`, `@babel/core`) and are not in the published tarball; `shell-quote` has no upstream patch yet (tracked).
- **Supply-chain hardening (low-noise).** Added a CI security gate — `npm audit --omit=dev --audit-level=high` — that fails the build only on shipped high+/critical vulnerabilities, keeping signal high without nagging on dev/low/moderate noise. Post-install scripts intentionally left enabled (no dep in the tree ships install/postinstall scripts; local scripts and CI actions must keep working).

## [8.5.0] - 2026-06-30

### Added
- **Version history now surfaces the transport request (#30).** `GetObjectVersions` / `Get<Object>Versions` now include `transportRequest` (e.g. `DS4K901917`) and `transportDescription` per version when the SAP version feed carries them — so an agent can map an object's versions to the transports that produced them, which is the "transports of an object" piece of #30. Comes from `@mcp-abap-adt/adt-clients` 7.2.0; no tool/argument change (the new fields are additive on each version entry).

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^7.2.0` and `@mcp-abap-adt/interfaces@^9.1.0`** (from `^7.1.0` / `^9.0.0`). 7.2.0 parses the per-version transport-request link into the new optional `IObjectVersion.transportRequest`/`transportDescription` (requires interfaces ^9.1.0). Non-breaking.

## [8.4.0] - 2026-06-29

### Added
- **Version diff tools (#30).** `GetObjectVersionDiff` (generic, ReadOnly) and per-object `Get<Object>VersionDiff` (HighLevel, 13 types — e.g. `GetClassVersionDiff`, `GetProgramVersionDiff`) return a unified diff between two object versions, given the two `content_uri`s from a `…Versions` call. Each fetches both version sources and diffs them (jsdiff, 3 lines of context); the response includes `identical` and the unified `diff`. Per-object `available_in` mirrors the type's `Get<Object>` tool. Completes #30's "diff between two versions" (2b) alongside the version-history (8.2.0) and per-object high-level (8.3.0) tools.

## [8.3.0] - 2026-06-29

### Added
- **Per-object high-level version tools (#30).** Added `Get<Object>Versions` and `Get<Object>VersionSource` for the 13 versioned object types (class, program, interface, function_group, function_module, table, structure, ddl, domain, data_element, package, behavior_definition, metadata_extension) to the **HighLevel** group — e.g. `GetProgramVersions`/`GetProgramVersionSource`, `GetClassVersions`/`GetClassVersionSource`. These mirror the per-object `Get<Object>` read tools (the way `GetProgram` coexists with the read-only `ReadProgram`), so development clients that run with the ReadOnly analytics group disabled still get object version history. Each tool's `available_in` matches its `Get<Object>` counterpart (e.g. `GetProgramVersions` is onprem/legacy only). The generic `GetObjectVersions`/`GetObjectVersionSource` in the ReadOnly group are unchanged.

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^7.1.0`** (from `^7.0.1`). 7.1.0 makes where-used result parsing namespace-prefix agnostic (`usagereferences:` vs `usageReferences:`), further hardening append detection in `GetStructuresList` (#128) on systems that emit the other prefix; it also adds per-group subpath exports (`/core`, `/runtime`, …) — not yet adopted here. Non-breaking; no tool contract changed.

## [8.2.0] - 2026-06-28

### Added
- **Object history tools (#30).** Two read-only tools backed by `@mcp-abap-adt/adt-clients` 7.0.0's version-history API: `GetObjectVersions` (lists an object's SAP version history — `versionId`, `author`, `updatedAt`, `title`, and an opaque `contentUri` per entry) and `GetObjectVersionSource` (fetches the source of a specific version by its `contentUri`). Both dispatch by `object_type` across the same 13 object types as the generic object tools (class, program, interface, function_group, function_module, table, structure, ddl, domain, data_element, package, behavior_definition, metadata_extension); object types without a version endpoint return a clear `UNSUPPORTED_OPERATION` error rather than raw HTTP.

### Changed
- **Migrated to `@mcp-abap-adt/adt-clients@^7.0.1` and `@mcp-abap-adt/interfaces@^9.0.0`** (from `^6.1.0` / `^7.2.0`). 7.0.1 also makes where-used resilient on S/4 systems whose `/usageReferences/scope` sub-resource returns 404 — the library now falls back to an unscoped search with client-side type narrowing, hardening the append detection in `GetStructuresList` (#128) at the library level. No mcp-abap-adt tool contract changed by the migration.

## [8.1.1] - 2026-06-27

### Fixed
- **`GetStructuresList` no longer loses append structures on heavily-used objects (#128).** The append (where-used) search now scopes to append structures only (`enableOnlyTypes: ['TABL/DS']`) instead of searching all types: where-used caps the number of returned records, so on a widely-referenced base (e.g. a standard S/4 table) the append records were crowded out by other reference types and dropped, yielding `0` appends. It also resolves the base `object_type` itself (try `structure`, fall back to `table`) so a table base no longer 404s on a structures URI, and it sets `appends_unavailable: true` when the where-used lookup fails for every object_type — so callers can tell "could not determine appends" apart from "no appends" instead of getting a silent `0`.

## [8.1.0] - 2026-06-26

### Added
- **Per-call `master_language` parameter on the high-level `Create*` tools** (#105). Optional; lets a caller set the master/original language of a single created object (e.g. `"DE"`, `"ZH"`), overriding the session default. Threaded into the ADT client as `config.masterLanguage`. Covers class, program, interface, ddl, domain, structure, table, table type, data element, function group, service definition, service binding, behavior definition, metadata extension, package. When omitted, resolution falls back to the session language (`SAP_LANGUAGE`) then `EN`.
- **`x-sap-language` HTTP/SSE request header** (#105). Per-request/per-session master-language override for created objects (precedence: tool parameter → `x-sap-language` header → `SAP_LANGUAGE` → `EN`). Carried in a request-scoped context (`AsyncLocalStorage`), not the process-global system-context cache, so it cannot leak across requests, sessions, or connection modes.
- **Compact facade `create`/`update`/`delete` now expose every routed object type's required arguments.** Previously many type-specific args (e.g. `table_name`, `structure_name`, `service_definition_name`, `ddl_code`, `lock_handle`, `implementation_code`, `properties`, `container_class`, `test_class`, `cds_view_name`, …) were absent from the compact schemas, so schema-driven MCP clients could not construct valid calls for most object types. All missing properties have been added as optional properties to `compactCreateSchema`, `compactUpdateSchema`, and `compactDeleteSchema`. Non-breaking (additive optional properties; compact schema `required` stays `['object_type']`; no routed handler changed).
- **Runtime guard `compactSchemaCompleteness.test.ts`** — fails CI if any routed handler's top-level required arg is not present in the corresponding compact schema, preventing future drift.
- **Corrected compact facade descriptions** for `HandlerCreate`: `UNIT_TEST` now advertises `container_class*/test_class*` and `CDS_UNIT_TEST` now advertises `class_name*/package_name*/cds_view_name*` (previously both incorrectly showed `run_id*`, which is an update/delete arg).

## [8.0.0] - 2026-06-26

### Changed (BREAKING)
- **`View` DDL-source tools renamed to `Ddl`.** Migrated to `@mcp-abap-adt/adt-clients@^6.0.0`, whose misnamed `getView()` client became the generic DDL-source client `getDdl()` (`/sap/bc/adt/ddic/ddl/sources/` — CDS views, AMDP table functions, other DDL sources). MCP tools renamed: `GetView`→`GetDdl`, `ReadView`→`ReadDdl`, `CreateView`→`CreateDdl`, `UpdateView`→`UpdateDdl`, `DeleteView`→`DeleteDdl`, `CheckView`→`CheckDdl`, `ActivateView`→`ActivateDdl`, and the `*ViewLow` variants → `*DdlLow`. The tool argument `view_name` is now `ddl_name`.
- **Generic object tools** (`LockObject`/`UnlockObject`/`CheckObject`/`ValidateObject`/`DeleteObject`): the `object_type` value `"view"` is renamed to `"ddl"` (removed, no alias).
- **Compact facade** (`HandlerGet`/`HandlerCreate`/… ): the `object_type` value `VIEW` is renamed to `DDL` and its `view_name` argument to `ddl_name` (removed, no alias).

## [7.2.1] - 2026-06-23

### Fixed
- **`GetStructuresList` now returns extension (append) structures in the tree.** Calling it with just a structure name (e.g. `ZMCP_SHR_STRU`) returns a hierarchy containing both the included structure (`kind: include`) and the appending structure that `extend type <this> with …` (`kind: append`). Previously appends were missed: the where-used lookup used the default scope (some object types unselected, so the extension's type was excluded) and a fragile `displayName`/`globalType` regex. It now uses `getWhereUsedList({ enableAllTypes: true })` and the parsed references. Also removed dead `.APPEND` source-parsing (ADT never emits `.APPEND` in a structure's source — appends are separate `extend type` objects). Verified end-to-end on a real system.

## [7.2.0] - 2026-06-22

### Added
- **DNS-rebinding protection for the HTTP/SSE transports.** `--http-allowed-hosts`/`--sse-allowed-hosts`, `--http-allowed-origins`/`--sse-allowed-origins`, and `--http-enable-dns-protection`/`--sse-enable-dns-protection` (plus the matching `MCP_HTTP_*`/`MCP_SSE_*` env vars and the `http`/`sse` `allowed-hosts`/`allowed-origins`/`enable-dns-protection` YAML keys) now take effect: when enabled with an allowlist, requests with a non-allowlisted `Host`/`Origin` header are rejected with HTTP 403. Transport-aware (http uses `http*`, sse uses `sse*`); applied in `registerRoutes` so both standalone and embedded modes are protected; `/mcp/health` is ungated. Defaults off (no-op). This is Host/Origin allowlist validation, NOT browser CORS. Values are matched exactly (Host includes port, e.g. `localhost:3000`). Implemented as own Express middleware rather than the now-deprecated SDK transport options.

## [7.1.3] - 2026-06-20

> Fixes the SSE transport host/port resolution, removes a broken CLI bin entry,
> and corrects the install documentation (`README.md`/`docs/` ship in `files`,
> so the doc fixes reach npm users with this release).

### Fixed
- **SSE transport now honours its own host/port.** `--transport=sse` resolved the final host/port from the HTTP defaults/flags (`httpHost`/`httpPort`, so it listened on `3000`), ignoring `--sse-host`/`--sse-port` and `MCP_SSE_HOST`/`MCP_SSE_PORT`. Host/port resolution is now transport-aware: SSE falls back to the SSE defaults (host `127.0.0.1`, port `3001`) and its `--sse-*` flags / `MCP_SSE_*` env vars take effect; the generic `--host`/`--port` still win when provided. (`src/lib/config/ServerConfigManager.ts`.)
- **Removed the dangling `mcp-abap-adt-v2` bin entry.** `package.json`/`package-lock.json` still mapped `mcp-abap-adt-v2` → `bin/mcp-abap-adt-v2.js`, a file removed in an earlier release, so a global install created a broken `mcp-abap-adt-v2` symlink. The only binary is `mcp-abap-adt`. Also fixed a stale `mcp-abap-adt-v2` example in `tools/show-storage-paths.js` help output.
- **Documentation accuracy sweep:**
  - Install docs/README used the wrong npm scope `@fr0ster/mcp-abap-adt`; corrected to `@mcp-abap-adt/core` (the GitHub repo path and the `io.github.fr0ster/…` registry id are unchanged).
  - Stale local-pack tarball names / version pins (`…-1.1.0/1.2.0.tgz`) → version-independent `mcp-abap-adt-core-<version>.tgz` (so they no longer drift); Node requirement `18` → `22+` (matches `engines`); removed the non-existent `npm run start:legacy` / `dev:stdio` references and the `bin/mcp-abap-adt-v2.js` run examples.
  - Corrected narrative drift: default transport is `stdio` (not HTTP); HTTP/SSE host default is `127.0.0.1` (not `0.0.0.0`); removed non-existent `--http`/`--sse` CLI shortcuts; refreshed handler-group tool counts and the `src/handlers/` directory list; the `system` handler group rides with `readonly` (it is not always included).
  - Regenerated `docs/user-guide/AVAILABLE_TOOLS*.md` from the current `TOOL_DEFINITION`s (function-include tools, `GetStructuresList`, `GetIncludesList` tree, `GetProgFullCode` removal, refreshed counts).
  - Removed documentation for the CORS / allowed-hosts / DNS-rebinding-protection options (`--http`/`--sse-allowed-origins`/`-allowed-hosts`/`-enable-dns-protection`, the matching `MCP_*` env vars, and the `http`/`sse` `allowed-origins`/`allowed-hosts`/`enable-dns-protection` YAML keys): they are parsed but not wired to the servers, so documenting them overstated capability. Actually implementing these is planned for a follow-up release.

## [7.1.2] - 2026-06-20

> **Test infrastructure only.** The published runtime (`dist/`) is unchanged from
> 7.1.1 — no tool, handler, or library behaviour changed for consumers. This
> release bundles integration-test reliability fixes and a stale-metadata fix.

### Fixed
- **`shared:setup` resilient to the cloud activation-run timeout.** Bulk-activating the ~24 shared objects in one activation run can exceed adt-clients' fixed ~45s request timeout; on a timeout the setup now skips the doomed full-group retries and falls back to batched activation (chunks of 5, with a second pass retrying only the leftovers) instead of failing.
- **Runtime profiling test produces a trace.** The runnable class now does measurable CPU work so the profiler arms and a trace is written; a trivial single-statement class finished before tracing engaged, so the trace never resolved (`Failed to resolve traceId`).
- **Runtime dump test actually creates and reads a dump** (was silently skipping or hitting a `400 session` error). It activates the division-by-zero class, triggers the dump on a separate connection (so the dumping run's server-side context loss does not poison the connection used to read the dump), fixes dump-id extraction from the feed entry (`id` field, plural `/runtime/dumps/<id>` path, URL-encoded, no decode), binds the read dump to the uniquely-named generated class, and fails (instead of skipping) when no dump is produced. `params.dump_id` remains the explicit opt-out for read-only environments.
- **`server.json` version** was stale at `7.0.3`; bumped to match the package version.

## [7.1.1] - 2026-06-19

### Fixed
- **`UpdateFunctionInclude` now supports an `activate` parameter** (default `false`) — when `true`, the include is activated after the source update so the new source becomes the active version, mirroring `UpdateFunctionModule`. Previously the tool always left the updated source inactive.
- Integration-test + `test-config.yaml.template` fixes for the new function-include / structure tools (verified end-to-end on a real system): the FUGR-include lifecycle update source is now a valid declaration (a bare executable statement in an include caused "Statement is not accessible"); the `ListFunctionGroupIncludes` test no longer asserts the generated `L<FUGR>UXX` collector is absent (the tool faithfully returns ALL `FUGR/I` includes — collector filtering is a backup-tool concern); the template seeds the shared `ZMCP_SHR_FGRP` / `Z_MCP_SHR_FM` the function-include tests reference.

## [7.1.0] - 2026-06-18

### Added
- **Function-group include tools.** Six new MCP tools expose ADT function-group include operations:
  - Read-only: `ReadFunctionInclude` (source + metadata), `ListFunctionGroupIncludes` (a FUGR's includes — TOP + custom), `ListFunctionModules` (a FUGR's function modules).
  - High-level: `CreateFunctionInclude`, `UpdateFunctionInclude`, `DeleteFunctionInclude`.
  - The list tools surface the new adt-clients `getUtils().listFunctionGroupIncludes()` / `listFunctionModules()` (nodestructure drill-down). `DeleteFunctionInclude` surfaces SAP's refusal message when an include can only be deleted via the Function Builder.
- Integration tests (`FunctionIncludeReadOnlyHandlers`, `FunctionIncludeHighHandlers`) and `tests/test-config.yaml.template` cases for the new tools.
- **Structure embedding tools (tree output).** New read-only `GetStructuresList` — recursively lists the structures embedded in an ABAP structure (or table) as a TREE. Each node records the embedded structure name, the `attribute` it is embedded under (named include `attr : include X;` vs anonymous `include X;` → `null`), and `kind`: `include` (from the source) or `append` (an extension found via where-used whose source is `extend type <this> with …`). Includes come from the DDL/classic source (`include X;`, `.INCLUDE`/`.APPEND`); appends are resolved via where-used (toggle with `include_extensions`, default true). Cycle-guarded. `GetIncludesList` reworked from a flat list to a recursive TREE (each include may have child includes; cycle-guarded, depth-capped). Integration test `GetStructuresListHandler` + `tests/test-config.yaml.template` case (shared structures `ZMCP_SHR_STRU` / `ZMCP_SHR_STRU_INC`).

### Changed
- Bumped `@mcp-abap-adt/adt-clients` from `^5.6.0` to `^5.8.0` (adds `listFunctionModules`/`listFunctionGroupIncludes`; `getFunctionInclude().read()` returns source; `delete()` surfaces server-refused deletions). Clean registry install (no `link:true`/`file:`).

## [7.0.3] - 2026-06-13

### Changed
- Bumped `@mcp-abap-adt/adt-clients` from `^5.5.0` to `^5.6.0`. Picks up: `package` create now honours the configurable master language (so `CreatePackage` stamps the session `SAP_LANGUAGE` like the other object types — #105), and the behaviorDefinition namespace URL-encoding fix (namespaced `/NSP/…` behavior definitions can now be read/locked/updated/activated/checked/unlocked/deleted). Clean registry install (no `link:true`/`file:` in the lockfile).

### Note
- Per-call `master_language` tool parameter on `Create*` and the inbound `X-SAP-Language` header override are a planned follow-up; this release wires the session-language default to package as well.

## [7.0.2] - 2026-06-13

### Added
- **Created objects now adopt the logon language as their master/original language.** `getSystemContext()` reads `SAP_LANGUAGE` into `masterLanguage`, and `createAdtClient()` forwards it to the ADT client, so every `Create*` tool stamps `adtcore:masterLanguage`/`adtcore:language` with the session language instead of always `EN`. When `SAP_LANGUAGE` is unset the client still defaults to `EN`. Requires the configured language to be installed on the target system (otherwise SAP normalizes it to the system default). (#105)

### Changed
- Bumped `@mcp-abap-adt/adt-clients` from `^5.4.4` to `^5.5.0` for the configurable-master-language support. Clean registry install (no `link:true`/`file:` in the lockfile).

### Note
- A per-call `master_language` parameter on the high-level `Create*` tool schemas (to override the session language per object) is planned as a follow-up; the underlying client already supports `config.masterLanguage`.

## [7.0.1] - 2026-06-11

### Fixed
- Bumped `@mcp-abap-adt/adt-clients` from `^5.4.2` to `^5.4.4` to pick up the stateful-lock-chain fix. Object writes (e.g. `UpdateClass`) no longer fail with HTTP `423 — not locked (invalid lock handle)` on older ABAP kernels (e.g. BASIS 7.55) over HTTP: the client now keeps the connection stateful for the whole `lock → check → update → unlock` chain across all object types, instead of switching back to stateless before the lock-bound PUT. Newer kernels (758/816) already tolerated the stateless write. No server-side API or tool-schema change. (#106)

## [7.0.0] - 2026-05-30

### Changed
- **BREAKING: `EmbeddableMcpServer` now applies `ReadVsGetDedupStrategy` by default.** Previously the embeddable server defaulted to `NoDedupStrategy`, so exposing `readonly` + `high` together surfaced both `Read<X>` and `Get<X>` for the same operation (e.g. `ReadProgram` + `GetProgram`), leaving tool selection up to the client. Embedders now get the same single-tool-per-operation view as the standalone launcher. Consumers that relied on both variants being exposed must opt out by passing `readOnlyDedupStrategy: new NoDedupStrategy()`. No code-level API change — the difference is the set of tools exposed to clients.

## [6.11.3] - 2026-05-30

### Removed
- **`GetProgFullCode` removed as a redundant read path.** A program or function group with includes can already be read through one canonical path — `ReadProgram` / `ReadFunctionGroup` (main) → `GetIncludesList` → `GetInclude` per include — and an explicit `GetInclude` is required anyway (includes can live outside any single object's tree). Two overlapping strategies made LLM and RAG-based tool selection non-deterministic. The piecemeal path covers function groups as well (`GetIncludesList` accepts `FUGR`), so no capability is lost. (#100)

### Changed
- **Sharpened source-read tool descriptions for clearer LLM / semantic tool selection.** `ReadProgram` now reads as "Read a MAIN ABAP program … NOT for includes — use `GetInclude`" (dropping the misleading "Create, Update" lead-in on a read-only tool), and `GetInclude` now reads as "Read ANY single ABAP include source by name, from anywhere in the repository … the correct tool for include names (PROG/I)". `GetIncludesList` is unchanged. (#100)

## [6.11.2] - 2026-05-29

### Fixed
- **`ReadProgram` could still return a silent `{ success: true, source_code: null }` for non-main-program names.** The 6.11.1 heuristic only fired when *both* source and metadata came back empty; when the `programs` endpoint returned metadata for a non-`PROG/P` object (e.g. an include) the response slipped through to a misleading `success: true` with `source_code: null`. `ReadProgram` now parses `adtcore:type` from the metadata and rejects anything other than a main program (`PROG/P`) with a structured `{ success: false, error: "invalid_object_type", object_type, message }`. No tool redirect is emitted — choosing the right tool is the consumer's decision. The tool description now states it works only for main programs (`PROG/P`). (#91)

## [6.11.1] - 2026-05-29

### Fixed
- **`ReadProgram` returned a silent `{ success: true, source_code: null }` for include names.** LLM agents loading a report's full source call `ReadProgram` on the include names returned by `GetIncludesList`, get `null`, read it as a permission/inactive-object problem rather than "wrong tool", and stall. A readable main program (`PROG/P`) always returns source; when both source and metadata come back empty the name is an include (`PROG/I`). `ReadProgram` now returns a structured `{ success: false, error: "include_name_passed", suggestion: "GetInclude(\"<name>\")" }` so the caller gets an actionable signal at the point of failure. (#91)
- **`GetProgFullCode` read include source via the wrong content key.** `handleGetInclude` returns `{ type: 'text', text }`, but two call sites read `c.data`: the recursive `collectIncludes` helper (so nested includes were never discovered) and the `FUGR` branch (so every function-group include came back as `code: null`). All sites now read `c.text`. (#91)

## [6.11.0] - 2026-05-28

### Added
- **`LockObjectLow` / `UnlockObjectLow` now support `function_module`.** The schema already advertised `function_module` with `GROUP|FM_NAME` name format, but the handlers returned an unsupported-operation error. Both now parse the compound name and delegate to `client.getFunctionModule().lock()/unlock()`. (#90)

### Changed
- **Tool descriptions aligned with implementation.** `GetWhereUsed` now lists the closed set of supported `object_type` values, documents the `GROUP|FM_NAME` format for function modules, clarifies that `view = CDS DDL source` (classic DDIC views unsupported), and warns about the cost of `enable_all_types`. `DeleteObjectLow` and the four compact `Handler{Create,Delete,Get,Update}` tools annotate `PROGRAM` as `[onprem/legacy only]` in their descriptions (no `available_in` change — the rest of the supported types are still valid on cloud). `GetIncludesList` spells out the four supported `object_type` enum values. (#90)
- **`server.json` version synced to package.json.** It had drifted to `6.8.0`; now follows the package version.

### Removed
- **Dead `filePath` / `writeResultToFile` plumbing.** A side-channel `filePath` argument was accepted (often without being declared in `inputSchema`) by ten read-only handlers — `GetInclude`, `GetIncludesList`, `GetSqlQuery`, `GetEnhancements`, `GetEnhancementSpot`, `GetEnhancementImpl`, `GetPackageContents`, `GetAbapAST`, `GetAbapSemanticAnalysis`, `GetAbapSystemSymbols`. The lib comment claimed it sandboxed writes to `./output`, but did no validation — any absolute path the process could write to was accepted. The feature was no longer relied on, so it has been removed along with `src/lib/writeResultToFile.ts`. (#90)

### Fixed
- **`tools/generate-tools-docs.js` truncated descriptions at the first inner quote.** Both the per-property and the top-level extractor used `/description\s*:\s*['"]([^'"]+)['"]/`, which stops the capture at the first `'` or `"` of any kind. New descriptions added in this release would have rendered as `Answers:`, `form`, `Supported values:` etc. in `AVAILABLE_TOOLS*.md`. Switched to a quote-balanced pattern with an unescape pass. (#90)

## [6.10.0] - 2026-05-24

### Added
- **`SearchSource` time budget → partial results.** New `time_budget_ms` argument: when the internal scan deadline is exceeded, the tool returns the hits gathered so far instead of nothing, with a new `truncated.by_timeout: true` flag. Set it below your client/transport timeout (e.g. `540000` for a 600s client). Addresses the "no partial result after 600s" failure in #89.

### Changed
- **`SearchSource` default `max_hits_per_object` raised `1` → `100`.** The old default of 1 silently capped per-object hits and tripped `truncated.by_object_cap` on any object with ≥2 matches. (#89)
- **`SearchSource` tool description clarified:** `by_object_cap` means a per-object hit cap was reached (raise `max_hits_per_object`), NOT a limit on the number of objects scanned (that is `max_objects` / `by_max_objects`). Added concurrency guidance — `concurrency` is capped at 16 per call; run only ONE `SearchSource` per destination at a time (parallel calls saturate the SAP scan backend). (#89)

### Notes
- The remaining #89 item — pushing the substring filter to a server-side ADT source-search endpoint (the only change that makes large-package scans *fast* rather than just *interruptible*) — is deferred pending live-system research into the ADT API.

## [6.9.2] - 2026-05-24

### Documentation
- README: document the NTLM hard-reject behavior in the Kerberos auth section (carries the connection `1.9.1` change to the published package).

## [6.9.1] - 2026-05-24

### Changed
- Bump `@mcp-abap-adt/connection` to `^1.9.1`, which adds **NTLM hard-reject** for Kerberos auth: a Kerberos connection now fails with a clear error if the SAP system offers NTLM (instead of silently swallowing the 401). Only Kerberos/SPNEGO is accepted.

## [6.9.0] - 2026-05-24

### Added
- **Certificate (mTLS) and Kerberos (SPNEGO) authentication** for on-prem HTTP connections. Select via `SAP_AUTH_TYPE=certificate` or `SAP_AUTH_TYPE=kerberos`.
  - Certificate: PEM (`SAP_CERT_PATH` + `SAP_CERT_KEY_PATH`) or PKCS#12 (`SAP_CERT_PFX_PATH` + optional `SAP_CERT_PASSPHRASE`). mTLS — no `SAP_USERNAME`/`SAP_PASSWORD` needed.
  - Kerberos: single-leg Negotiate via the optional `kerberos` native package; SPN from `SAP_KERBEROS_SPN` (or derived `HTTP@<host>`, service class via `SAP_KERBEROS_SERVICE`). Requires a valid TGT (`kinit`) or keytab on the host.
  - Both bypass the auth-broker (no browser/OAuth flow). Requires `@mcp-abap-adt/interfaces@^7.2.0`, `@mcp-abap-adt/connection@^1.9.0`.

### ⚠️ Help wanted — not yet validated on a live system
These two auth paths pass full unit coverage but have **not** been exercised against a real SAP system. If you have an on-prem system with **client-certificate** or **Kerberos/SPNEGO** SSO, please try `SAP_AUTH_TYPE=certificate`/`kerberos` and report results — especially whether Kerberos works with a single-leg Negotiate token or your system requires mutual-auth continuation. Please open an issue with what you see; feedback will confirm or refine these flows.

## [6.8.0] - 2026-05-16

### Changed
- `SearchSource.packages` now accepts ABAP `*` masks (e.g. `Z*`, `ZFI_*`, `/NS/Z*`) alongside exact dev-class names. Mask resolution reuses the same ADT informationsystem/search path that `SearchObject` uses for `objectType=DEVC`. Mask resolution is best-effort and capped at the ADT result window (1000 references); for certainty, pass concrete package names. The tool description carries the no-guarantees disclosure so an LLM caller sees it.
- `SearchSource.scanned.packages` now reports the resolved-and-deduplicated starting-package count (post-mask resolution, post-dedup) instead of raw input length. Closes #87.

### Notes
- `+` (single-char) wildcard probed against an on-premise system and found unsupported by the ADT `informationsystem/search` endpoint (despite SAP CP-pattern docs). Dropped from public examples; the resolver still detects `+` for forward-compat with backends that may honor it.

## [6.7.0] - 2026-05-14

### Added
- `SearchSource` (onprem + legacy) — source-text search across ABAP repository objects without invoking `SUBMIT AFX_CODE_SCANNER`. Scans programs (`PROG/P`), function groups (`FUGR/F`, including FMs and FUGR/PU/PD/PT/PY auto-includes), and classes (`CLAS/OC`, main include only in v1). Supports AND-query, up to three exclusion substrings, per-object hit cap, comment-line skip, subpackage recursion, object-name glob filter, bounded parallelism (default 8, max 16), and a deterministic `truncated` signal (`by_object_cap` / `by_max_objects`). Cloud is explicitly out of scope (no indexed source-search endpoint; see fr0ster/mcp-abap-adt-clients#36). Closes #79.

### Notes
- Comments are **searched by default**. Set `exclude_comments=true` to drop col-1 `*` and full-line `"` comment lines (AFX-strict semantics; whitespace-prefixed `*` is not a comment in ABAP and is never skipped).
- The `version` parameter affects PROG and CLAS main include reads only — FUGR subincludes are always read against the active version because the include endpoint exposes no version selector.
- Class subincludes (CCDEF / CCMAC / CCAU / CCIMP / CCPUBLIC) are not yet enumerable through the MCP surface and are out of scope for v1; tracked as a follow-up.

## [6.6.0] - 2026-05-14

### Added
- `RuntimeRunClass` (onprem + cloud) — execute an ABAP class implementing `if_oo_adt_classrun` and return its stdout text. Optional `profile=true` runs through the profiler and additionally surfaces `profile.profiler_id` / `profile.trace_id` (same retry tunables as the previous tool).
- `RuntimeRunProgram` (onprem only) — execute an ABAP report and return its stdout text. Optional `profile=true` starts a profiler trace; trace must be located afterwards via `RuntimeListProfilerTraceFiles` (program execution is fire-and-forget).

### Deprecated
- `RuntimeRunClassWithProfiling` and `RuntimeRunProgramWithProfiling` are now marked deprecated in their tool descriptions. They remain functional. Prefer the unified `RuntimeRunClass` / `RuntimeRunProgram` with `profile=true`. Scheduled for removal in a future major release.

## [6.5.3] - 2026-05-13

### Added
- `RuntimeRunClassWithProfiling` now accepts optional `max_trace_attempts`, `trace_retry_delay_ms`, and `trace_lookup_uris` so callers can tune trace-resolution polling. Defaults remain 5 attempts × 2000 ms; raise on slow systems (e.g. SAP trial cloud) where the trace file is written with extra delay. Closes #82.

## [6.5.2] - 2026-05-13

### Fixed
- Bump `@mcp-abap-adt/adt-clients` to `^5.4.2` and `@mcp-abap-adt/connection` to `^1.8.1` to pick up the stale-CSRF 401 recovery fix (fr0ster/mcp-abap-connection#7, originally reported as #78). On on-prem SAP with basic auth, a cached-but-stale CSRF token caused POST/PUT/DELETE to fail permanently with `401 + login HTML`; the connection layer now detects this case, clears the token/cookies, and retries.

## [6.5.1] - 2026-04-24

### Documentation
- README: mention optional `readOnlyDedupStrategy` in the `EmbeddableMcpServer` example and link to the dedup strategies section in `HANDLERS_MANAGEMENT.md`.

## [6.5.0] - 2026-04-24

### Added
- `EmbeddableMcpServer` accepts optional `readOnlyDedupStrategy: IReadOnlyDedupStrategy` to hide duplicate `Read<X>` readonly handlers when another group (HighLevel / LowLevel / Compact) contributes an equivalent. Ships two implementations: `NoDedupStrategy` (default — no behavior change for existing consumers) and `ReadVsGetDedupStrategy` (hides `Read<X>` when `Get<X>` is exposed). Consumers can also plug custom strategies for role-based rules. Exported from `@mcp-abap-adt/core/handlers` and `@mcp-abap-adt/core/server`.
- CLI launcher validates `--exposition` — `compact` must be exposed alone, `high` and `low` are mutually exclusive. Fails fast at startup with a clear error on misconfiguration.
- Diagnostic scripts `scripts/read-fm.ts` and `scripts/probe-fm.ts` for reproducing function-module endpoint quirks against an arbitrary env file.

### Changed
- CLI launcher opts into `ReadVsGetDedupStrategy` by default, so running the shipped server no longer exposes duplicate pairs like `ReadFunctionModule` + `GetFunctionModule` when both `readonly` and `high` are enabled.

### Fixed
- `ReadFunctionModule` / `GetFunctionModule`: ADT resolves function modules by name regardless of the group segment in the URL, so passing a wrong group silently returned the correct FM's source and echoed the wrong group back in the response. Both handlers now read metadata first, verify the owning group via `<adtcore:containerRef/>`, and reject mismatches with an explicit error (`Function module X belongs to group Y, not Z.`). The response now echoes the real group from metadata rather than the input.

### Backward compatibility
- `EmbeddableMcpServer` default dedup is `NoDedupStrategy` — existing consumers see no change in exposed tool sets until they explicitly pass a strategy.
- Invalid `--exposition` combinations previously silently produced duplicate-tool errors at runtime or exposed overlapping handlers; they now fail at startup with an explicit message.

## [6.4.1] - 2026-04-21

### Fixed
- `docker/Dockerfile`: switch default `MCP_TRANSPORT` from `stdio` to `http` so the image runs as an HTTP MCP server out of the box
- `docker/Dockerfile`: correct launcher path (`dist/server/v2/launcher.js` → `dist/server/launcher.js`) — previous path did not exist and prevented the container from starting
- `docker/Dockerfile`: pass `--allow-destination-header` so callers can supply SAP connection parameters via request headers (no default SAP connection baked into the image)
- `docker/Dockerfile`: fix healthcheck endpoint (`/health` → `/mcp/health`) to match the actual route exposed by `StreamableHttpServer`
- `docker/Dockerfile`: use `npm run build:fast` in the builder stage — the full `build` runs Biome which requires `.gitignore`, but `.dockerignore` excludes it

## [6.4.0] - 2026-04-20

### Added
- `EmbeddableMcpServer` accepts a new optional `systemType: 'onprem' | 'cloud' | 'legacy'` option. When set, it overrides the process-global `SAP_SYSTEM_TYPE` env var for the `available_in` tool filter of that server instance only. Enables hosts that serve multiple SAP systems per request (e.g., proxies routing to a mix of on-premise Cloud Connector and cloud-hosted destinations) to register the correct tool set per instance without mutating `process.env`. (#69)
- `BaseMcpServer` constructor accepts the same `systemType` option for subclasses.

### Changed
- Filter-skip debug log now reports whether the resolved system type came from the per-instance option or the env var (`source=option` / `source=env`).

### Backward compatibility
- `systemType` is optional; omitting it preserves the previous behavior (env var fallback, default `cloud`). No consumer changes required.

## [6.3.1] - 2026-04-19

### Changed
- Bumped `@mcp-abap-adt/adt-clients` to ^5.2.1 to drop transitive `node-rfc` dependency in favor of `@mcp-abap-adt/sap-rfc-lite`

## [6.3.0] - 2026-04-18

### Changed
- Enriched all CRUD tool descriptions (Create, Read, Update, Activate) with structured Operation/Subject context for improved RAG-based tool selection (#66)
- Unified description format across all 13 object types: Class, Program, Table, View, Domain, DataElement, Interface, FunctionModule, BehaviorDefinition, MetadataExtension, ServiceDefinition, ServiceBinding, Structure

## [6.2.2] - 2026-04-17

### Added
- Debug and tracing scripts: `debug-profiling`, `get-dump`, `list-dumps`, `list-traces`
- All scripts accept CLI parameters (`--class`, `--user`, `--id`, etc.) and support `--help`

## [6.2.1] - 2026-04-17

### Fixed
- `SAP_SYSTEM_TYPE` was commented out in `.env.example` — users on on-premise systems silently lost access to Program tools because the default is `cloud`

### Documentation
- Added `SAP_SYSTEM_TYPE` to all `.env` examples in installation and CLI docs
- Added `SAP_SYSTEM_TYPE` to SAP Connection environment variables reference

## [6.2.0] - 2026-04-16

### Changed
- Updated `@mcp-abap-adt/connection` to ^1.8.0
- Updated `@mcp-abap-adt/adt-clients` to ^5.1.0

## [6.1.0] - 2026-04-16

### Changed
- RFC connection is no longer tied to legacy systems — it is now a general-purpose connection transport for any on-prem system with SAP NW RFC SDK (closes #63)

## [6.0.0] - 2026-04-16

### Breaking Changes
- **Removed** `RuntimeListDumps` tool — use `RuntimeListFeeds(feed_type='dumps')` instead, which uses the same ADT feed API as Eclipse and avoids timezone issues
- **Removed** `datetime` and `user` parameters from `RuntimeGetDumpById` — `dump_id` is now the only required parameter; get dump IDs from `RuntimeListFeeds` first

### Fixed
- `UpdateInterface` fails with "Parameter corrNr could not be found" on SAP BTP ABAP Cloud — added missing `transportRequest` parameter to interface update call (closes #61)

### Changed
- `RuntimeGetDumpById` simplified: only accepts `dump_id` (from `RuntimeListFeeds`), no more datetime+user search with ±60s window (closes #62)
- Compact `HandlerDumpList` now delegates to `RuntimeListFeeds` instead of removed `RuntimeListDumps`

## [5.2.0] - 2026-04-15

### Added
- `ActivateServiceDefinition` handler (high + low level) for standalone activation of ABAP service definitions (closes #60)
- `ActivateServiceBinding` handler (high + low level) for standalone activation of ABAP service bindings (closes #60)
- Integration test for ServiceBinding high-level handlers (create with variant, activate, delete)
- Shared service definition `ZMCP_SHR_SRVD01` in shared_dependencies for binding tests
- Service definitions support in shared:setup and shared:teardown

### Changed
- `CreateServiceBinding`: replaced `binding_type` (ODataV2/ODataV4) with `binding_variant` using `ServiceBindingVariant` type — supports ODATA_V2_UI, ODATA_V2_WEB_API, ODATA_V4_UI, ODATA_V4_WEB_API; default changed to ODATA_V4_UI (Fiori Elements) (closes #59, #60)
- `UpdateServiceBinding`: replaced `service_type` with `binding_variant` for consistent API
- Upgraded `@mcp-abap-adt/interfaces` to ^7.0.0, `@mcp-abap-adt/adt-clients` to ^5.0.0
- Long test timeout increased from 400s to 600s

## [5.1.1] - 2026-04-13

### Fixed
- Update handlers must unlock objects in finally block on failure — `UpdateBehaviorDefinition` and `UpdateMetadataExtension` now wrap lock/update/unlock in try/finally to prevent stale locks when update fails (closes #57)

### Changed
- Upgraded `@mcp-abap-adt/adt-clients` to 4.0.5

## [5.1.0] - 2026-04-13

### Added
- 13 high-level Check tools for standalone syntax/semantic validation of ABAP objects (closes #54): CheckBehaviorDefinition, CheckClass, CheckDataElement, CheckDomain, CheckFunctionGroup, CheckFunctionModule, CheckInterface, CheckMetadataExtension, CheckPackage, CheckProgram, CheckStructure, CheckTable, CheckView
- Normalized response contract for Check tools: shared `object_name` field, `session_id`/`session_state` stripped from output
- `normalizeCheckResponse` utility for consistent Check tool response normalization
- Integration tests for all 13 Check handlers with step-by-step logging

## [5.0.11] - 2026-04-13

### Fixed
- `IAbapConnection.connect()` is now part of the interface contract — CSRF token and session cookies are established before any ADT requests, removing unsafe `as any` cast (relates to #53)

### Changed
- Upgraded `@mcp-abap-adt/interfaces` to ^6.1.0, `@mcp-abap-adt/connection` to ^1.6.0

## [5.0.10] - 2026-04-13

### Changed
- Dropped Node 20 support, minimum is now Node 22

## [5.0.9] - 2026-04-13

### Fixed
- Skip syntax check when saving without activation (`activate=false`) — allows uploading source code with unresolved dependencies (e.g., CDS views with circular references) for later mass activation via `ActivateObjects` (closes #52)

## [5.0.8] - 2026-04-13

### Added
- `ActivateObjects` tool for group/mass activation of any ABAP object types (closes #49)
- Per-type Activate tools in high-level group: ActivateDomain, ActivateDataElement, ActivateTable, ActivateStructure, ActivateView, ActivateClass, ActivateInterface, ActivateProgram, ActivateFunctionModule, ActivateFunctionGroup, ActivateBehaviorDefinition, ActivateMetadataExtension
- Uncommented `ActivateObjectLow` in low-level group
- Known Limitations section in architecture docs — parallel write tool calls are not supported

### Fixed
- Objects not activating after creation — added long polling wait between unlock and activate in 10 high-level handlers (closes #47)

## [5.0.6] - 2026-04-13

### Fixed
- Stdio mode: log output no longer leaks into stdout (reserved for JSON-RPC protocol) — all logger fallbacks now use stderr or noop (closes #46)
- CSRF token errors on write operations — `resolveSystemContext` was making HTTP requests on the handler connection, invalidating cookies/CSRF token (closes #45)

### Changed
- **Breaking:** Removed `resolveSystemContext` and `resetSystemContextCache` from public API — these were internal functions that mutated connection state. Use `getSystemContext()` (read-only) and `setSystemContext()` instead.
- `EmbeddableMcpServer` now accepts `systemContext` option to set system info without HTTP calls
- `BaseMcpServer` no longer calls `resolveSystemContext` on the handler connection — system context is resolved once at startup on a temporary connection

## [5.0.4] - 2026-04-13

### Added
- Export `resolveSystemContext`, `getSystemContext`, `resetSystemContextCache` and `IAdtSystemContext` from `@mcp-abap-adt/core/utils` for consumers that bypass `BaseMcpServer` (closes #44)

### Changed
- Updated `@mcp-abap-adt/adt-clients` to 4.0.4 — validates responsible person before create to prevent cryptic SAP error

## [5.0.3] - 2026-04-12

### Changed
- Updated `@mcp-abap-adt/adt-clients` to 4.0.3 — fixes `$TMP` and similar local package handling

## [5.0.2] - 2026-04-11

### Changed
- Improved tool descriptions for RAG search quality — front-loaded action verbs, added "Answers:" trigger phrases for GetWhereUsed, SearchObject, and all Read* handlers (closes #42)

## [5.0.1] - 2026-04-11

### Removed
- Compact wrappers `HandlerFeedList`, `HandlerSystemMessageList`, `HandlerGatewayErrorList` — duplicated system-level tools, causing LLM tool selection confusion

## [5.0.0] - 2026-04-11

### Changed
- Migrated to `@mcp-abap-adt/adt-clients` 4.0.0 factory API (`getProfiler()`, `getDumps()`, `getFeeds()`)

### Added
- `RuntimeListFeeds` — unified ADT feed reader (descriptors, variants, dumps, system messages, gateway errors)
- `RuntimeListSystemMessages` — SM02 system messages
- `RuntimeGetGatewayErrorLog` — SAP Gateway error log (/IWFND/ERROR_LOG) with detail view
- Compact wrappers: `HandlerFeedList`, `HandlerSystemMessageList`, `HandlerGatewayErrorList`

## [4.9.0] - 2026-04-08

### Changed
- Merged `RuntimeAnalyzeDump` into `RuntimeGetDumpById` — one tool with `response_mode` parameter (`payload`, `summary`, `both`) instead of two overlapping tools

### Removed
- `RuntimeAnalyzeDump` tool (use `RuntimeGetDumpById` with `response_mode: "summary"` instead)

## [4.8.9] - 2026-04-07

### Changed
- `SearchObject` now returns compact TSV (tab-separated) format instead of JSON, further reducing payload size

## [4.8.8] - 2026-04-07

### Fixed
- `SearchObject` now returns compact JSON instead of raw XML, reducing payload size significantly (fixes #39)

## [4.8.7] - 2026-04-06

### Fixed
- `GetPackageTree` now returns an error for non-existent packages instead of an empty tree (fixes #38)

## [4.8.6] - 2026-04-05

### Fixed
- Skip SAP auth flow for MCP ping requests (protocol-level check, no SAP connection needed)
- Serialize concurrent OAuth token acquisition per destination to prevent port conflicts

### Changed
- Disable `x-mcp-destination` header processing by default; opt-in via `--allow-destination-header` flag (HTTP/SSE)

## [4.8.5] - 2026-04-05

### Fixed
- Pass logger to `createAdtClient()` in all 150 handlers for proper adt-clients logging
- Retry on transient SAP errors (SWB_TOOL019) in HighTester after delete+create
- Update `@mcp-abap-adt/adt-clients` to 3.14.5

## [4.8.4] - 2026-04-05

### Fixed
- BDEF low-level test: wrap unlock in try-catch to prevent lock leak on failure
- shared:setup: retry group activation up to 3 times to resolve circular dependencies

## [4.8.3] - 2026-04-04

### Fixed
- Domain/DataElement create handlers: use lock + read-modify-write update pattern instead of full chain (fixes intermittent "description is missing" errors)
- Update `@mcp-abap-adt/adt-clients` to 3.14.4 (fixes DataElement create XML)

### Changed
- Add `shared:setup` prerequisite step to testing documentation

## [4.8.2] - 2026-04-04

### Changed
- Update all dependencies to latest versions (except express)
- Migrate to TypeScript 6, add `rootDir` to tsconfig.json
- Fix test type errors for TypeScript 6 compatibility

## [4.8.1] - 2026-04-02

### Changed
- Add build (tsc) step to pre-commit hook to catch type errors before commit

## [4.8.0] - 2026-04-02

### Added
- `RuntimeListDumps`: new `from` / `to` parameters (YYYYMMDDHHMMSS system local time) for server-side time-range filtering. Response is now a structured `dumps` array with `dump_id`, `datetime`, `error`, `title`, and `user` fields — replaces the raw atom feed payload.
- `RuntimeGetDumpById`: dump lookup by `datetime` + `user` without knowing the dump ID. Pass `datetime` (ISO or `"YYYY-MM-DD HH:MM:SS"`) and `user` to resolve the dump automatically using a ±2-minute server-side window and ±60-second client-side match. `dump_id` is now optional.

### Changed
- `RuntimeGetDumpById`: `dump_id` parameter is no longer required — provide either `dump_id` or `datetime` + `user`.

## [4.7.1] - 2026-04-01

### Fixed
- Update server.json version to match package version

## [4.7.0] - 2026-04-01

### Changed
- Replace archived `node-rfc` with `@mcp-abap-adt/sap-rfc-lite` — a lightweight maintained fork with the same API surface. This change only affects RFC connections to legacy SAP systems (BASIS < 7.50). HTTP connections are not affected. If you experience issues with legacy RFC connections, please open an issue and downgrade to v4.6.0.

## [4.6.0] - 2026-03-31

### Added
- HTTPS/TLS support for HTTP and SSE server transports. Configure via CLI (`--tls-cert`, `--tls-key`, `--tls-ca`), environment variables (`MCP_TLS_CERT`, `MCP_TLS_KEY`, `MCP_TLS_CA`), or YAML config (`tls:` section). Protocol is auto-detected from cert + key presence.

## [4.5.2] - 2026-03-27

### Added
- Pre-commit hook via husky + lint-staged — auto-fixes formatting and lint issues before commit so CI stays green.

## [4.5.1] - 2026-03-26

### Changed
- Rewrite `ListTransports` handler to use `AdtClient.getRequest().list()` with proper Accept negotiation instead of direct `connection.makeAdtRequest()`. Update `@mcp-abap-adt/adt-clients` to 3.13.0.
- Add integration tests for `ListTransports` handler.

## [4.5.0] - 2026-03-26

### Fixed
- Give `SAP_AUTH_TYPE` priority over `SAP_JWT_TOKEN` in test helpers — fixes onprem basic-auth tests failing when OS has stale BTP JWT token (#24).

### Changed
- Update `@mcp-abap-adt/adt-clients` to 3.12.0 — adds 415 Content-Type negotiation with auto-retry and caching. Accept correction enabled by default (#22, #23).

## [4.4.2] - 2026-03-26

### Fixed
- Guarantee unlock via `try-finally` in all update handlers — prevents locked objects when errors occur between lock and unlock (#22). Affected: UpdateProgram, UpdateClass, UpdateInterface, UpdateView, UpdateTable, UpdateStructure, UpdateDomain, UpdateServiceDefinition, UpdateDataElement.

## [4.4.1] - 2026-03-26

### Improved
- Rewrite `SearchObject` tool description with operation-first approach for better RAG discoverability (#21). Description now leads with action verbs (find, search, locate, check exists) instead of object type lists, so embedding vectors match user intent queries like "is there a program named X?".

## [4.4.0] - 2026-03-22

### Improved
- Enrich 15 tool descriptions with domain-specific keywords for better vector RAG discoverability (#20). Tools like `SearchObject`, `GetTypeInfo`, `GetTransaction`, `GetTableContents`, and others now include ABAP object type names (DEVC, CLAS, TABL, DDLS, BDEF, DDLX, etc.) so embedding-based tool discovery returns correct results.

## [4.3.2] - 2026-03-20

### Improved
- Suppress `ping` request logging in StreamableHttpServer and SseServer — ping is now silent unless debug logging is enabled, reducing log noise.

## [4.3.1] - 2026-03-20

### Improved
- StreamableHttpServer request logging now includes MCP method, tool name, destination, and completion status. Helps diagnose issues like #19 where health polls generate excessive `tools/list` noise.

## [4.3.0] - 2026-03-19

### Added
- `GET /mcp/health` endpoint for HTTP and SSE transports — lightweight health check without MCP protocol overhead. Returns `status`, `uptime`, `version`, `transport`, and `activeSessions` (SSE only). Resolves #18.
- Unit tests for health endpoint (both transports).

## [4.2.1] - 2026-03-15

### Fixed
- Shorten `server.json` description to fit MCP registry 100-character limit.

## [4.2.0] - 2026-03-15

### Added
- **16 new Read\* tools** — read source code and metadata for all object types with CRUD handlers:
  ReadClass, ReadInterface, ReadProgram, ReadTable, ReadStructure, ReadView, ReadDomain,
  ReadDataElement, ReadFunctionModule, ReadFunctionGroup, ReadPackage, ReadServiceDefinition,
  ReadServiceBinding, ReadMetadataExtension, ReadBehaviorDefinition, ReadBehaviorImplementation.
- `transport_request` parameter for UpdateBehaviorDefinition (low), UpdateMetadataExtension (high).
- `record_changes` parameter for CreatePackage (high + low).
- Transported Object CRUD integration test reproducing GitHub #11 (transport lock issue on legacy systems).

### Fixed
- `SAP_SYSTEM_TYPE` now propagated from test config to `process.env`, so `createAdtClient` correctly selects `AdtClientLegacy` on legacy systems.
- `transport_request` passed in class update tests for transportable packages.
- UpdateDataElement now passes `transportRequest` to adt-clients.
- BDEF low test resilience: guaranteed BIMPL unlock via try/finally, delay after delete in cleanup, skip create if BDEF already exists (transport re-create limitation).
- Removed duplicate GetFunction handler (delegates to GetFunctionModule).
- Auto-detect JWT auth for `--env-path`, SAP_CLIENT auto-resolve.

## [4.1.1] - 2026-03-13

### Fixed
- Unit test `systemContext.test.ts` updated to match `SAP_SYSTEM_TYPE` env var approach (removed obsolete `isModernAdtSystem` mock).

## [4.1.0] - 2026-03-13

### Added
- `SAP_SYSTEM_TYPE` environment variable (`cloud` | `onprem` | `legacy`) to explicitly control SAP system type. Default: `cloud`.
- `--system-type` CLI argument as alternative to the env var.
- Eager HTTP session initialization — `connect()` is now called for all connection types (not just RFC), establishing CSRF token and cookies before the first request.

### Changed
- Removed unreliable auto-detection via `/sap/bc/adt/core/discovery`. System type is now determined solely by `SAP_SYSTEM_TYPE`.
- **Migration note:** on-premise users must set `SAP_SYSTEM_TYPE=onprem` in `.env` to access on-premise-only tools (e.g., Programs).

### Fixed
- 403 errors on first request to SAP systems (e.g., E96) that require pre-established session cookies.
- Inconsistent legacy detection across different shell environments, proxy configs, and ICM sessions.

## [4.0.0] - 2026-03-13

### Added
- **Legacy system support (BASIS < 7.50)**: automatic detection of legacy systems, `AdtClientLegacy` factory, RFC connection transport via `SADT_REST_RFC_ENDPOINT`.
- **RFC connection type**: `--connection-type=rfc` CLI flag and `SAP_CONNECTION_TYPE=rfc` env var for legacy systems requiring SAP NW RFC SDK.
- **`available_in` mechanism**: each handler's `TOOL_DEFINITION` declares supported environments (`onprem`, `cloud`, `legacy`). Unsupported tools are hidden from clients at registration time.
- **Legacy `available_in` on 102 handlers**: Class, Interface, View, Program, Function Group/Module, Package (read/update/delete), Include, Unit Test, and common utilities.
- **FunctionGroup/FunctionModule on cloud**: previously restricted to on-premise only.
- **Runtime profiling and dumps on cloud**: class-based profiling now works on ABAP Cloud.
- **Shared dependencies management**: `npm run shared:setup` / `shared:teardown` / `shared:check` for test objects.
- **Test infrastructure**: `test:init` / `test:reinit` scripts, explicit connection config (`env`, `system_type`, `connection_type`) in `test-config.yaml`, `available_in` support in test cases for system-aware skipping.
- **AVAILABLE_TOOLS_LEGACY.md**: generated documentation listing 115 legacy-compatible tools.

### Changed
- **BREAKING: Node 18 dropped** — minimum Node.js version is now 20.0.0.
- **BREAKING: `@mcp-abap-adt/adt-clients` upgraded** from 2.x to 3.11.2 (major API changes).
- **BREAKING: `@mcp-abap-adt/connection` upgraded** to 1.5.3.
- **CI matrix**: Node 20 + 25 on 3 OS for push/PR; Node 20/22/24/25 for release.
- **Guaranteed unlock**: force-release DDIC locks, unlock-on-error in CreateDataElement/CreateDomain.
- **TADIR conflict retry**: automatic retry on 409 TADIR conflict during create operations.

### Fixed
- Circular reference in CDS unit test handlers.
- i18n check handling (adt-clients 3.8.7).
- MetadataExtension high/low test object conflicts (separate config keys).
- Function test lock conflicts (separate high/low test objects).
- Package tests use `update()` for lock/unlock.
- Jest 30 deprecated `--testPathPattern` migrated to `--testPathPatterns`.
- `SAP_USER` → `SAP_USERNAME` in configuration examples.

## [3.2.1] - 2026-03-07

### Fixed
- **Integration test cleanup**: close MCP connections, reuse auth session, random ports.

## [3.2.0] - 2026-03-05

### Added
- **GetTableContents handler**: fully implemented — was a stub returning "temporarily unavailable", now reads table data via ADT Data Preview API with field extraction and SQL query generation.

### Changed
- **parseSqlQueryXml**: exported from `handleGetSqlQuery` for reuse in `GetTableContents`.

## [3.1.0] - 2026-03-04

### Added
- **BehaviorImplementation low-level MCP tools**: registered `ValidateBehaviorImplementationLow`, `CreateBehaviorImplementationLow`, `LockBehaviorImplementationLow` in LowLevelHandlersGroup.

### Fixed
- **System context not passed to AdtClient**: `createAdtClient()` now forwards `responsible` and `masterSystem` from resolved system context to `AdtClient` options. Fixes package creation on BTP Cloud failing with "Enter a valid user, not , as the person responsible".
- **ValidatePackageLow schema**: added missing `super_package` property to `inputSchema.properties` (was in `required` but not declared — MCP SDK rejected the parameter in hard mode).
- **CreatePackageLow handler**: removed incorrect `createResult` check — `AdtPackage.create()` returns `{ errors: [] }` without `createResult` (packages are containers with no response body).

## [3.0.0] - 2026-03-04

### Changed
- **BREAKING: Separate Create and Update** — Create handlers no longer accept source code. Use Update after Create to set source code.

## [2.7.5] - 2026-03-03

### Fixed
- **MCP Registry publish**: sync `server.json` version with npm package version (`2.5.2` → `2.7.5`).

## [2.7.4] - 2026-03-03

### Added
- **System context HTTP headers for HTTP/SSE transport**:
  - `x-sap-master-system` and `x-sap-responsible` headers allow per-request system context override.
  - Priority: HTTP headers → `process.env` → cloud `getSystemInformation()` API.
  - Enables on-prem transport request binding for HTTP/SSE connections without `.env` file.
- **System context cache isolation**: cache is reset before each non-stdio request to prevent stale values leaking between requests targeting different SAP systems.

## [2.7.3] - 2026-03-03

### Fixed
- **Release workflow lint gate** for `v2.7.2`:
  - Applied Biome formatting/import ordering fixes in updated hard-mode test infrastructure and integration suites.
  - Kept hard-mode behavior unchanged; this patch is focused on CI/release pipeline stability.

## [2.7.2] - 2026-03-03

### Added
- **YAML-driven MCP hard mode test infrastructure**:
  - Added `environment.integration_hard_mode` support for integration tests.
  - Added real MCP client execution path for `stdio`, `sse`, and `http` transports.
  - Added MCP CRUD smoke/matrix scripts in `tools/`.

### Fixed
- **Real MCP integration gaps in tests**:
  - Lambda-based integration suites now support hard mode via real MCP tool calls.
  - `LowTester` hard mode now bootstraps MCP session (`GetSession`) so low-level lock/unlock flows receive required `session_id`.
  - Hard mode test object names now include per-run suffix to prevent object name collisions between runs.
- **System context bootstrap on server startup**:
  - Launcher now hydrates on-prem system context env values earlier so real MCP runs consistently resolve context.

## [2.7.1] - 2026-03-01

### Added
- **`SAP_MASTER_SYSTEM` and `SAP_RESPONSIBLE`** documented in CLI help (`--help`) and `.env.example`.

## [2.7.0] - 2026-03-01

### Added
- **System context support for on-premise systems** (issue #11):
  - `masterSystem` and `responsible` are now passed to all ADT create/update XML requests via `IAdtSystemContext`.
  - On-prem resolution: `SAP_MASTER_SYSTEM` env var → `getSystemInformation()` API fallback (cloud).
  - Responsible resolution: `SAP_RESPONSIBLE` env var → `SAP_USERNAME` fallback → API.
  - Ensures correct transport request binding on on-premise systems.
- **New `.env` variables for on-premise configuration**:
  - `SAP_MASTER_SYSTEM` — SAP system ID (the three-character SID). Required for on-prem create/update operations.
  - `SAP_RESPONSIBLE` — Responsible user (optional, falls back to `SAP_USERNAME`).
- **Test infrastructure**: `resolveTestSystemContext()` resolves system context from YAML config for integration tests.

### Changed
- **Upgraded `@mcp-abap-adt/adt-clients`** from `^2.0.0` to `^2.2.0`.
- Renamed `default_system` → `default_master_system` in test config template.

## [2.6.1] - 2026-02-27

### Fixed
- **`UpdateProgram` missing `transport_request`**: Added `transport_request` to schema, interface, and `.update()` call — same fix as other handlers in 2.6.0.

### Changed
- **Upgraded `@mcp-abap-adt/adt-clients`** to `1.2.2`.

## [2.6.0] - 2026-02-27

### Added
- **`ListTransports` tool** (read-only):
  - Lists transport requests for the current or specified user.
  - Filters by modifiable status (default: modifiable only).
  - Use before create/update to find the correct transport request.

### Fixed
- **`transportRequest` forwarding in all high-level handlers** (issue #11):
  - Create handlers now forward `transportRequest` to the internal update (PUT) step: `CreateFunctionModule`, `CreateTable`, `CreateInterface`, `CreateView`, `CreateProgram`, `CreateDomain`, `CreateDataElement`.
  - Standalone update handlers now forward `transportRequest`: `UpdateStructure`, `UpdateDomain`, `UpdateServiceDefinition`.
  - Added `transport_request` to tool schemas where it was missing: `UpdateClass`, `UpdateView`, `UpdateBehaviorDefinition`.

### Changed
- **Upgraded `@mcp-abap-adt/adt-clients`** from `0.3.22` to `1.2.1`.

### Documentation
- Regenerated tools documentation:
  - `docs/user-guide/AVAILABLE_TOOLS.md`
  - `docs/user-guide/AVAILABLE_TOOLS_HIGH.md`
  - `docs/user-guide/AVAILABLE_TOOLS_LOW.md`
  - `docs/user-guide/AVAILABLE_TOOLS_COMPACT.md`
  - `docs/user-guide/AVAILABLE_TOOLS_READONLY.md`

## [2.5.2] - 2026-02-23
### Fixed
- **`--mcp` precedence over local `.env`**:
  - Fixed CLI fallback logic so `.env` from current working directory is no longer auto-loaded when `--mcp=<destination>` is provided.
  - Startup auth source display now correctly prioritizes `service-key: <destination>` over `.env`.
- **JWT auth error diagnostics**:
  - Improved HTTP/SSE request-time error reporting for missing JWT tokens by surfacing token provider failure reason in `BaseMcpServer`.
- **Auth broker runtime behavior**:
  - Fixed v2 auth-broker config to respect `--unsafe` instead of always forcing safe in-memory stores.

### Added
- **Browser OAuth callback port override**:
  - Added `--browser-auth-port=<port>` and `MCP_BROWSER_AUTH_PORT` to override auth callback server port (useful when default ports are occupied).
- **Inspector runtime dependency safety**:
  - Added explicit `express-rate-limit` dev dependency to avoid missing transitive package issues during `dev:http` inspector startup.

### Documentation
- Updated auth and CLI docs for `--mcp` behavior and browser auth callback port override:
  - `README.md`
  - `docs/user-guide/AUTHENTICATION.md`
  - CLI help text via `ServerConfigManager`.

## [2.5.1] - 2026-02-21
### Changed
- **Compact handler descriptions**:
  - Reworked compact handler descriptions to be explicit and deterministic for tool routing.
  - Added per-`object_type` required parameter mapping directly in handler descriptions (`TYPE(param*)` format).
  - Clarified read vs validate intent to avoid `HandlerGet` / `HandlerValidate` confusion.
- **Compact schemas metadata**:
  - Added missing parameter descriptions in compact schemas to remove `No description` in generated tool docs.

### Documentation
- Regenerated tools documentation:
  - `docs/user-guide/AVAILABLE_TOOLS.md`
  - `docs/user-guide/AVAILABLE_TOOLS_HIGH.md`
  - `docs/user-guide/AVAILABLE_TOOLS_COMPACT.md`

## [2.5.0] - 2026-02-21
### Added
- **Compact facade CRUD routing**:
  - Added compact facade CRUD operations routed by `object_type`.
  - Added compact router/matrix coverage for supported object/action combinations.
- **Compact lifecycle and test handlers**:
  - Added compact handlers for validation, unlock, and unit test workflows.

### Changed
- **Compact routing architecture**:
  - Removed legacy `HandlerAction` path and standardized on dedicated compact handlers.

## [2.4.2] - 2026-02-20
### Added
- **Service Binding high-level tools**:
  - Added `CreateServiceBinding`, `GetServiceBinding`, `UpdateServiceBinding`, `DeleteServiceBinding`, `ListServiceBindingTypes`, `ValidateServiceBinding`.
  - Added `serviceBindingPayloadUtils` for response parsing/format normalization.
- **Runtime profiling tools**:
  - Added `RuntimeAnalyzeProfilerTrace`, `RuntimeRunClassWithProfiling`, `RuntimeRunProgramWithProfiling`.

### Changed
- **System read-only handlers**:
  - Migrated `GetAllTypes`, `GetObjectStructure`, and `GetSqlQuery` to `AdtClient` flow.
- **Lint/type hygiene**:
  - Removed explicit `any` usage in new service binding/runtime handlers and high-level handler registrations.

## [2.4.1] - 2026-02-17
### Fixed
- **Dev HTTP/SSE launch scripts**:
  - Fixed dist entry path to `dist/server/launcher.js` in `tools/dev-http-v2.js` and `tools/dev-sse-v2.js`.
  - Fixed `dev:http` transport argument to `--transport=http`.
- **HTTP/SSE server startup reliability**:
  - Updated standalone server startup flow to listen on `listening`/`error` events, preventing false "started" logs followed by silent exits.
  - Kept strong server references in launcher to avoid premature process shutdown.

### Changed
- **Runtime profiling + dumps explorer**:
  - Refocused tool workflow to class-based profiling run flow.
  - Improved ABAP user resolution/validation and diagnostics for dumps/traces filtering.
  - Improved object validation/update flow and trace feed handling in interactive tool.
- **Tools documentation**:
  - Updated `tools/README.md` to reflect class-focused profiling flow and ABAP user resolution behavior.

## [2.4.0] - 2026-02-15
### Added
- **Runtime diagnostics tools**:
  - Added runtime profiling tools: `RuntimeCreateProfilerTraceParameters`, `RuntimeListProfilerTraceFiles`, `RuntimeGetProfilerTraceData`.
  - Added runtime dump tools: `RuntimeListDumps`, `RuntimeGetDumpById`.
- **Architecture documentation**:
  - Added comprehensive architecture document: `docs/architecture/ARCHITECTURE.md`.

### Changed
- **Runtime payload format**:
  - Runtime profiling and dump handlers now return parsed JSON payloads (instead of raw XML strings in `payload`).
  - Runtime dump read uses `dump_id` input (`RuntimeGetDumpById`) instead of URI-based input.
- **Dependencies**:
  - Updated `@mcp-abap-adt/adt-clients` to `^0.3.16`.

### Documentation
- Regenerated tools docs (`docs/user-guide/AVAILABLE_TOOLS*.md`) with runtime diagnostics tools.
- Updated `README.md` feature list with runtime diagnostics capabilities.

## [2.3.1] - 2026-02-13
### Fixed
- **YAML config flag compatibility**:
  - Added `--conf` support as an alias for `--config` in argument parsing.
  - Fixed YAML template flow: when config file is missing, template generation now exits cleanly instead of continuing into inspection-only mode.
- **YAML env config clarity**:
  - Added `env-path` YAML option to map directly to `--env-path`.
  - Clarified `env` as destination name and removed duplicate `allowed-origins` entry in template.
- **HTTP/SSE connection context resolution**:
  - Enforced priority: `x-mcp-destination` header -> server default destination (`--mcp` / `--env-path`) -> `400` error.
  - HTTP default-destination broker initialization now uses the resolved destination key.

## [2.3.0] - 2026-02-13
### Changed
- **.env parsing policy**:
  - Inline comments are no longer parsed from values.
  - `#` is treated as a comment only when it starts the line.
  - This avoids accidental truncation of secrets containing `#` (for example passwords/tokens).
- **Update tool error handling**:
  - Added unified ADT/SAP error extraction for update handlers to improve `409` conflict diagnostics.
  - XML exception payloads (`exc:exception`) are now surfaced as detailed user-facing errors in previously generic update flows.
- **GetTypeInfo structure fallback**:
  - Added optional structure lookup fallback (`include_structure_fallback`, default: `true`).
  - Fallback is executed only when type lookups return `404` or empty result.
  - Non-`404` errors no longer silently fall through to unrelated lookups.

### Documentation
- Updated `.env` comments guidance in:
  - `README.md`
  - `docs/user-guide/AUTHENTICATION.md`

## [2.2.7] - 2026-02-12
### Fixed
- **CI (Biome)**: Applied formatting fixes required by `npx biome check src --diagnostic-level=error`.
  - `src/handlers/function_module/high/handleGetFunctionModule.ts`
  - `src/lib/config/envResolver.ts`

## [2.2.6] - 2026-02-12
### Changed
- **Function Module handlers**: Fixed parameter propagation for function module operations:
  - `GetFunctionModule` and `DeleteFunctionModule` now require and pass `function_group_name`.
  - `GetFunction` (read-only) now requires and passes `function_group`.
  - `UpdateFunctionModule` (high/low) now forwards `transport_request` to ADT update calls.
- **CLI env resolution**: Updated env argument behavior:
  - `--env=<name>` now resolves to platform sessions path: `{sessions}/<name>.env`.
  - Added `--env-path=<path|file>` for explicit `.env` file usage.
  - `MCP_ENV_PATH` now maps to explicit env file path behavior (same as `--env-path`).
- **Errors**: Improved function module update error messages for transport-related `400` responses and XML SAP errors.

## [2.2.5] - 2026-02-11
### Changed
- **Tools docs generator**: Reworked `tools/generate-tools-docs.js` to scan only handler code in `src/handlers/**`.
- **Tools docs structure**: Updated `docs/user-guide/AVAILABLE_TOOLS.md` hierarchy to `Group (level) → Object (folder) → Tools`.
- **Coverage fix**: Ensured BDEF and other handler folders are included consistently in generated tools documentation.

## [2.2.4] - 2026-02-11
### Changed
- **Discoverability metadata**: Updated npm keywords and package metadata to improve MCP search relevance for ABAP, ABAP Cloud, JWT/XSUAA, and service-key flows.
- **Registry description**: Shortened `server.json` description to meet the MCP publisher 100-character constraint.
- **README positioning**: Clarified first-screen value proposition around full CRUD, On-Premise + ABAP Cloud support, and auth options.

## [2.2.3] - 2026-02-10
### Added
- **Docs**: Added dedicated Terminology and Authentication guides, with links from README.

### Changed
- **README**: Reworked first-screen content and links to emphasize configurator usage and destinations.
- **Docs structure**: Moved GitHub configuration README into deployment docs and fixed internal links.
- **Client configuration docs**: Linked to the configurator repo and usage guide.

## [2.2.2] - 2026-02-10
### Added
- **Client support**: Added OpenCode and Copilot configuration support.
- **Claude config**: Added `.mcp.json` project configuration and docs.
- **Configurator options**: Added URL, headers, and timeout options in `mcp-abap-adt-configure`.

### Changed
- **Configurator split**: Removed `mcp-abap-adt-configure` from core. Use `@mcp-abap-adt/configurator` (repo: `mcp-abap-adt-conf`) with `mcp-conf` instead.
- **Codex/Goose handling**: Improved transport handling and timeout defaults for non-stdio transports.
- **Default-disabled entries**: Updated JSON config handling and docs to keep new entries disabled by default.
- **Streamable HTTP**: Refactored server handling for per-request connections.

### Fixed
- **Goose config**: Corrected enabled state handling in `writeGooseConfig`.

## [2.2.0] - 2026-02-09
### Added
- **MCP Registry metadata**: Added `server.json` and `mcpName` for registry publishing.
- **Client configurator**: Added `mcp-abap-adt-configure` to add/enable/disable/remove MCP entries across clients.
- **Auto-config docs**: Added `docs/installation/CLIENT_INSTALLERS.md` with usage and common tasks.

### Changed
- **Default logger loading**: Lazy-load logger to avoid bundler issues with optional transports.
- **Claude config**: Write MCP settings under `projects.<full_path>.mcpServers` for Claude CLI on Linux.
- **Config defaults**: New entries for Cline/Codex/Windsurf/Goose are disabled by default; enable explicitly.

## [2.1.7] - 2026-01-29
### Fixed
- **UpdateLocalTestClass**: Added detailed SAP error information for 409 conflict errors to improve troubleshooting (#6)

## [2.1.6] - 2026-01-29
### Fixed
- **GetIncludesList, GetObjectsList, GetObjectsByType, GetEnhancements, GetObjectInfo**: Migrate from deprecated `fetchNodeStructure` stub to `AdtClient.getUtils().fetchNodeStructure()` - fixes "not implemented" errors

### Changed
- **LowTester logging**: Unified to compact format with emojis, matching LambdaTester output style

## [2.1.5] - 2026-01-28
### Added
- **Startup diagnostics**: Display SAP connection configuration at server startup when using `--env` parameter
  - Shows source file, SAP URL, client, auth type, and UAA URL
  - Tokens and secrets are safely masked (first/last 4 chars for long values, full mask for short)
  - Helps diagnose auth issues by showing which config is actually used

## [2.1.4] - 2026-01-21
### Fixed
- **CreateLocalTestClass**: Return full SAP error details on failure (including the original response payload).

## [2.1.3] - 2026-01-02
### Changed
- **Documentation**: Restored the stateful ADT flow guide without file-based session persistence references.
- **Available tools**: Regenerated `docs/user-guide/AVAILABLE_TOOLS.md` and restored links across docs.

### Removed
- **Lock/session persistence**: Removed filesystem lock registry and session persistence helpers/config from core and tests.
- **CLI commands**: `adt-lock-object`, `adt-unlock-object`, `adt-manage-locks`, `adt-manage-sessions`, and `adt-unlock-objects` removed from package bins.
- **User guides**: Removed usage/scenario docs tied to legacy session flows.

## [2.1.2] - 2026-01-02
### Changed
- **Lock registry types**: `LockState.objectType` now uses `AdtObjectType` with normalization for legacy entries.
- **adt-lock-object**: No longer registers lock handles in `.locks/active-locks.json`; session save only.

### Removed
- **CLI commands**: `adt-unlock-object`, `adt-manage-locks`, `adt-manage-sessions`, and `adt-unlock-objects` removed from package bins.

## [2.1.1] - 2025-12-31
### Changed
- **@mcp-abap-adt/auth-broker**: bumped to `^0.3.0` - auto-detect service key format, credentials wrapper support, debug logging
- **@mcp-abap-adt/auth-stores**: bumped to `^0.3.0`

## [2.1.0] - 2025-12-31
### Fixed
- Updated `@mcp-abap-adt/auth-broker` so installs now pull `0.2.17` instead of the stale `0.2.14` release that was hiding upstream fixes.
- Removed the accidental `@mcp-abap-adt/core` dependency that caused consumers to download the old `1.4.1` tarball.

## [2.0.3] - 2025-12-31
### Changed
- **@mcp-abap-adt/auth-broker**: bumped to `0.2.15` so the locked dependency pulls in the latest fixes referenced by the release.

### Fixed
- **CI workflow package install**: `.github/workflows/ci.yml` now looks for `mcp-abap-adt-core-*.tgz`, matching the actual npm pack output before testing global install.

## [2.0.2] - 2025-12-30
### Changed
- **GetWhereUsed handler**: Now uses `getWhereUsedList()` from adt-clients and returns parsed JSON with structured references instead of raw XML

### Fixed
- **Release workflow**: Simplified to use npm registry instead of uploading tgz artifacts

## [2.0.1] - 2025-12-30
### Documentation
- Added glama.ai badge with security/license/quality grades
- Updated README example to use `EmbeddableMcpServer` instead of deprecated `HandlerExporter.registerOnServer()`

## [2.0.0] - 2025-12-30
### Added
- **EmbeddableMcpServer**: New server class for external integration
  - Accepts injected `AbapConnection` from consumer
  - Extends `BaseMcpServer` with proper handler registration
  - Configurable exposition levels: `readonly`, `high`, `low`, `system`, `search`
  - Export via `@mcp-abap-adt/core/server`

### Changed
- **HandlerExporter**: Now serves only as registry factory
  - Use `createRegistry()` to get `IHandlersRegistry` for custom scenarios
  - `getHandlerEntries()` and `getToolNames()` still available for inspection

### Removed
- **BREAKING**: `HandlerExporter.registerOnServer()` method removed
  - Had bug with handler signature (passed context twice)
  - Replace with `EmbeddableMcpServer` for cleaner architecture

### Migration Guide
```typescript
// Before (v1.x - broken)
import { HandlerExporter } from '@mcp-abap-adt/core/handlers';
const exporter = new HandlerExporter({ includeReadOnly: true, includeHighLevel: true });
const mcpServer = new McpServer({ name: 'mcp-abap-adt', version: '1.0.0' });
exporter.registerOnServer(mcpServer, () => connection, logger);

// After (v2.x)
import { EmbeddableMcpServer } from '@mcp-abap-adt/core/server';
const server = new EmbeddableMcpServer({
  connection,
  logger,
  exposition: ['readonly', 'high'],
});
await server.connect(transport);
```

## [1.4.3] - 2025-12-29
### Documentation
- **CLI Help**: Extended `--help` output with comprehensive environment variables documentation
  - Added MCP Server Configuration section (`MCP_TRANSPORT`, `MCP_HTTP_HOST`, `MCP_HTTP_PORT`, `MCP_SSE_HOST`, `MCP_SSE_PORT`, `MCP_ENV_PATH`, `MCP_UNSAFE`, `MCP_USE_AUTH_BROKER`, `MCP_BROWSER`)
  - Added Debug Options section (`DEBUG_HANDLERS`, `DEBUG_CONNECTORS`, `DEBUG_CONNECTION_MANAGER`, `HANDLER_LOG_SILENT`)
  - Extended SAP Connection section with JWT/OAuth2 variables (`SAP_REFRESH_TOKEN`, `SAP_UAA_URL`, `SAP_UAA_CLIENT_ID`, `SAP_UAA_CLIENT_SECRET`, `SAP_LANGUAGE`)
- **CLI_OPTIONS.md**: Added missing environment variables documentation
  - Added `MCP_UNSAFE`, `MCP_USE_AUTH_BROKER`, `MCP_BROWSER` to General section
  - Added JWT/OAuth2 authentication variables to SAP Connection section
  - New Auth-Broker section with `AUTH_BROKER_PATH` and debug variables
  - New Debug section with handler and connector logging options
- **INSTALLATION.md**: Expanded Environment Variables section with full reference and link to CLI_OPTIONS.md

## [1.4.2] - 2025-12-29
### Fixed
- **Version path**: Fixed incorrect path to package.json in `--version` command

## [1.4.1] - 2025-12-29
### Changed
- **Package renamed**: Changed from `@fr0ster/mcp-abap-adt` to `@mcp-abap-adt/core` for npm publishing
- **Package now public**: Removed `private: true` flag to allow npm publishing

### Added
- **Inspection-only mode**: Server can now start in stdio mode without connection parameters for tool inspection (used by glama.ai)
- **MockAbapConnection**: Added mock connection class for inspection-only mode that returns descriptive error when tools are executed
- **Docker inspection support**: Added `Dockerfile.inspect` and `docker-compose.inspect.yml` for local testing of inspection mode
- **CLAUDE.md**: Added project documentation for Claude Code assistance

## [1.3.0] - 2025-12-29
### Added
- **glama.json**: Added configuration for compatibility with the Glama platform.
- **Node.js Debugging**: Added `--inspect` support to Docker container and exposed port 9229.
- **MCP_TRANSPORT Environment Variable**: Added support for selecting transport mode via environment variable.

### Changed
- **@mcp-abap-adt/adt-clients Updated**: Upgraded to version 0.3.13, bringing fixes for recursion and 406 Accept errors.
- **GetPackageTree Optimized**: Simplified implementation by using the library's `getPackageHierarchy` method, ensuring correct recursive traversal of subpackages.
- **GetPackageContents Enhanced**: Added support for `include_subpackages`, `max_depth`, and `include_descriptions` parameters.
- **Docker Defaults**: Changed default transport to `stdio` in Docker and updated healthcheck logic.

## [1.2.9] - 2025-12-29
### Changed
- **v1 McpHandlers Refactoring**: Rewrote `McpHandlers` to use `HandlerExporter` internally. This ensures the legacy embeddable server (v1) stays in sync with all tools available in v2 while reducing code duplication.
- **Shared Schema Utilities**: Replaced duplicated `jsonSchemaToZod` logic in `v1` with a central implementation from `src/lib/handlers/utils/schemaUtils.ts`.
- **Documentation Generator**: Updated `tools/generate-tools-docs.js` category mapping to support the standardized `GetBehaviorDefinition` naming.

### Removed
- **GetBdef compatibility adapter**: Removed the manual adapter for `GetBdef` in v1 server. All tools now use standard names (e.g., `GetBehaviorDefinition`).

### Added
- **tsx** added to `devDependencies` for improved TypeScript execution and testing.

## [1.2.8] - 2025-12-29
### Added
- **GetPackageContents** tool: New read-only tool to retrieve objects inside an ABAP package (moved from legacy `GetPackage`).

### Changed
- **GetPackage** tool: Migrated to high-level API (`AdtClient.getPackage().read()`). Now returns package metadata and supports `version` parameter (`active`/`inactive`).
- **GetFunction** tool: Updated to support `version` parameter and migrated to new `adt-clients` signature.
- **High-level handlers**: Improved parameter handling and consistency with new `adt-clients` versioning requirements.
- Test cleanup documentation updated to clarify `afterEach` behavior and multi-object cleanup requirements.
- Test runners (`LowTester`/`HighTester`) now emit step-level flow logs for validate/create/lock/update/unlock/activate.
- Package cleanup can use a fresh connection with optional `connection_config` for locked session cases.

### Fixed
- Package create now treats ADT "import" 404 as success when the package is readable.
- Function group/module low-level create handles transient 400/empty responses with read verification.
- Table create now validates and creates with explicit descriptions to satisfy ADT requirements.
- Package low-level tests avoid double-unlock during cleanup.

## [1.2.7] - 2025-12-27
### Changed
- GetPackageTree now builds the tree from node-structure traversal to preserve package/subpackage hierarchy and ordering.
- Package tree nodes now include `adtType`, normalized `type`, `codeFormat`, and `restoreStatus` for parity with backup tooling.
- Migrated handler usage to `AdtClient` now that `CrudClient`/`ReadOnlyClient` are removed in `@mcp-abap-adt/adt-clients`.

### Fixed
- Updated handler typings to match `@mcp-abap-adt/adt-clients@0.3.2` (I* config/state interfaces).
- SearchObject now uses `AdtUtils.searchObjects` instead of the removed `SharedBuilder` export.
- Restored `encodeSapObjectName` helper in `utils` to avoid relying on unstable client exports.

## [1.2.6] - 2025-12-23
### Fixed
- Fixed LICENSE file - corrected copyright attribution (removed incorrect fork author)
- Fixed TypeScript compilation errors in test files:
  - Updated `handlers.test.ts` to use high-level handlers instead of removed readonly handlers
  - Removed non-existent `getAuthHeaders` import from `utils.test.ts`
  - Fixed `sessionHelpers.ts` - added type assertions for connection methods not in `IAbapConnection` interface (`getConfig`, `connect`)
  - Fixed `ClassCrudClientDirect.test.ts` - added type assertions for `connect()` and `reset()` methods
  - Fixed `BehaviorImplementationLowHandlers.test.ts` - removed invalid `session_id` and `session_state` parameters from `UnlockClassArgs`

## [1.2.5] - 2025-12-23
### Removed
- **Removed duplicate readonly handlers that duplicate high-level CRUD operations**
  - Deleted `handleGetClass.ts` (replaced by high-level `GetClass`)
  - Deleted `handleGetDomain.ts` (replaced by high-level `GetDomain`)
  - Deleted `handleGetDataElement.ts` (replaced by high-level `GetDataElement`)
  - Deleted `handleGetTable.ts` (replaced by high-level `GetTable`)
  - Deleted `handleGetStructure.ts` (replaced by high-level `GetStructure`)
  - Deleted `handleGetView.ts` (replaced by high-level `GetView`)
  - Deleted `handleGetServiceDefinition.ts` (replaced by high-level `GetServiceDefinition`)
  - Deleted `handleGetProgram.ts` (replaced by high-level `GetProgram`)
  - Deleted `handleGetInterface.ts` (replaced by high-level `GetInterface`)
  - Deleted `handleGetFunctionGroup.ts` (replaced by high-level `GetFunctionGroup`)
  - Deleted `handleGetBdef.ts` (replaced by high-level `GetBehaviorDefinition`)

### Changed
- **v1 server now uses high-level handlers instead of readonly duplicates**
  - `GetClass`, `GetDomain`, `GetDataElement`, `GetTable`, `GetStructure`, `GetView`, `GetServiceDefinition`, `GetProgram`, `GetInterface`, `GetFunctionGroup` now use high-level handlers internally
  - `GetBdef` now uses `GetBehaviorDefinition` high-level handler with parameter adapter for backward compatibility
  - All high-level handlers support `version` parameter (active/inactive) for better flexibility

### Fixed
- Fixed TypeScript type errors in `handleGetAbapSystemSymbols.ts`
  - Added proper JSON parsing for `GetClass` and `GetInterface` responses
  - Fixed type assertions for class and interface data
- Fixed TypeScript type error in `utils.ts`
  - Added type assertion for `makeAdtRequest` return type
- Fixed documentation generator (`tools/generate-tools-docs.js`)
  - Updated regex pattern to support multi-line imports in handler groups
  - Now correctly detects all handlers including system and search handlers
  - Documentation now includes all 219 tools (76 high-level, 116 low-level, 27 read-only)

## [1.2.4] - 2025-12-22
### Changed
- **Migrated from ESLint+Prettier to Biome**
  - Removed ESLint and Prettier dependencies
  - Added @biomejs/biome for faster linting and formatting
  - Configured Biome with strict rules for production code
  - Relaxed rules for test files (noImplicitAnyLet, noExplicitAny)
  - Updated package.json scripts: `lint`, `lint:check`, `format`
  - Updated `npm run build` to include Biome check before TypeScript compilation

### Fixed
- Fixed TypeScript errors in production code:
  - `handleGetAbapAST.ts` - Fixed regex match types and while loop patterns in 4 methods
  - `handleGetObjectInfo.ts` - Added type annotation for `packageName`
  - `handleDescribeByList.ts` - Added type annotation for `parsed`
  - `handleValidateDataElement.ts` - Added type assertion for `AxiosResponse`
  - `handleCreateClass.ts` - Added `ClassBuilderState` type import
  - `handleDeleteObject.ts` - Changed `any` to `unknown` for response
  - `handleGetEnhancementSpot.ts` - Fixed array types and while loops
  - `handleGetProgFullCode.ts` - Fixed 3 while loops with regex.exec() pattern
- All production code now passes strict Biome rules (no implicit any, no assignments in expressions)

### Added
- Added Biome check to CI workflow (`.github/workflows/ci.yml`)
- Added Biome check to Release workflow (`.github/workflows/release.yml`)

### Dependencies
- Updated `@mcp-abap-adt/adt-clients` to ^0.2.6
- Updated `@mcp-abap-adt/adt-interfaces` to ^0.2.6
- Added `@biomejs/biome` ^2.3.10 as devDependency
- Removed `eslint` and `prettier` dependencies

## [1.2.3] - 2025-12-22
### Fixed
- Removed unused import of `IAbapConnectionExtended` from `@mcp-abap-adt/interfaces`
  - Interface was removed in interfaces package v1.1.0

## [1.2.2] - 2025-12-22
### Changed
- **BREAKING: Removed legacy-server.ts**
  - Full removal of 3000+ line legacy server with CLI, AuthBroker, .env parsing, etc.
  - v1 module now exports only lightweight `EmbeddableMcpServer` class

### Added
- **EmbeddableMcpServer** - lightweight MCP server for embedding
  - Minimal class (~100 lines) for external HTTP server integration
  - Constructor takes `context: HandlerContext` with connection and logger
  - Handlers registered immediately in constructor - no `run()` method needed
  - Access underlying `McpServer` via `.mcpServer` getter
  - Configurable `exposition` levels: `readonly`, `high`, `low`, `system`
  
### Removed
- `mcp_abap_adt_server` class (was 3000+ lines with CLI, transports, AuthBroker)
- `setAbapConnectionOverride()` function
- `ServerOptions` interface
- All CLI argument parsing
- All transport management (stdio, SSE, streamable-http)
- AuthBroker integration
- .env file loading logic

### Migration Guide
**For embedding in external servers:**
```typescript
// Before (1.2.x)
import { mcp_abap_adt_server } from '@fr0ster/mcp-abap-adt/server/v1';
const server = new mcp_abap_adt_server({ connection, allowProcessExit: false });
server.registerHandlers({ connection, logger });

// After (1.2.2)
import { EmbeddableMcpServer } from '@fr0ster/mcp-abap-adt/server/v1';
const server = new EmbeddableMcpServer({
  context: { connection, logger },
  exposition: ['readonly', 'high']
});
const mcpServer = server.mcpServer; // Use with transport
```

## [1.2.1] - 2025-12-22
### Added
- **Subpath export `./utils`** for internal utilities access
  - `@fr0ster/mcp-abap-adt/utils` - exports `sessionContext`, `getManagedConnection`, and other utilities
  - Required for an embedding server to access session context

## [1.2.0] - 2025-12-21
### Changed
- **BREAKING: v2 is now the default server**
  - `mcp-abap-adt` command now runs v2 server (was v1)
  - v1 server moved to `legacy-server.ts`, accessible via `npm run start:legacy`
  - Removed separate `mcp-abap-adt-v2` binary

- **v1 becomes Handler Exporter**
  - v1/index.ts now exports `HandlerExporter` class for external server integration
  - Allows registering ABAP ADT handlers on any McpServer instance
  - Designed for embedding into existing Express/CDS/CAP servers

### Added
- **Subpath exports** for modular imports
  - `@fr0ster/mcp-abap-adt` - main package (unchanged)
  - `@fr0ster/mcp-abap-adt/handlers` - HandlerExporter and handler groups
  - `@fr0ster/mcp-abap-adt/server/v1` - v1 module (exporter + legacy server)
  - v2 server is internal, not exported as subpath

- **HandlerExporter class** for programmatic handler registration
  - `new HandlerExporter(options?)` - create exporter with configurable handler groups
  - `registerOnServer(mcpServer, connectionProvider)` - register handlers with connection injection
  - `getHandlerEntries()` - get raw handler entries for custom registration
  - `getToolNames()` - list all available tool names
  - `createRegistry()` - create IHandlersRegistry for v2 servers

- **Handler Groups** - modular handler organization
  - `ReadOnlyHandlersGroup` - read-only handlers (getProgram, getClass, etc.)
  - `HighLevelHandlersGroup` - high-level operations
  - `LowLevelHandlersGroup` - low-level operations
  - `SystemHandlersGroup` - system handlers
  - `SearchHandlersGroup` - search handlers

### Migration Guide
**For CLI users:**
- No changes needed - `mcp-abap-adt` command works the same
- To use legacy v1 server: `npm run start:legacy`

**For library users:**
```typescript
// Old way (v1 server class) - still works via legacy import
import { mcp_abap_adt_server } from '@fr0ster/mcp-abap-adt';

// New way (handler exporter) - recommended
import { HandlerExporter } from '@fr0ster/mcp-abap-adt/handlers';

const exporter = new HandlerExporter();
exporter.registerOnServer(mcpServer, () => getConnection());
```

**For CAP/CDS projects with file: dependency:**
Add path mapping to tsconfig.json:
```json
{
  "paths": {
    "@fr0ster/mcp-abap-adt/handlers": ["./submodules/mcp-abap-adt/dist/lib/handlers/index"]
  }
}
```

## [1.1.32] - 2025-12-21
### Added
- **v2 HTTP Server Injection**: Added support for external HTTP application injection in v2 servers
  - New `IHttpApplication` interface for Express-like HTTP applications
  - `StreamableHttpServer` and `SseServer` now support `app` option in constructor
  - New `registerRoutes(app, options?)` method for embedding into existing Express/CDS/CAP servers
  - Enables integration with CAP-based applications
  - Helper methods: `getPath()`, `getSsePath()`, `getPostPath()`

## [1.1.31] - 2025-12-21
### Fixed
- **CLI `--version` flag**: Fixed package.json path resolution for both v1 and v2 servers
  - Path now correctly resolves from `dist/server/v1/` and `dist/server/v2/` to root `package.json`

## [1.1.30] - 2025-12-21
### Added
- **MCP Server v2 Architecture**:
  - New modular server architecture with `BaseMcpServer`, `StdioServer`, `StreamableHttpServer`
  - Handler registration system with Dependency Injection pattern
  - `HandlerContext` for unified connection and logging access in handlers
  - `ServerConfigManager` for centralized configuration management
  - `AuthBrokerConfig` for V2 server configuration
  - `StdioLogger` for minimal logging in stdio transport
  - Transport-specific server implementations (stdio, SSE, HTTP)

- **Headless Browser Mode**: Added `--browser` CLI parameter for SSH and remote sessions
  - `--browser=headless`: Logs authentication URL and waits for manual callback
  - `--browser=none`: Logs URL and rejects immediately (for automated tests)
  - `--browser=system`: Opens system default browser (default)
  - `--browser=chrome|edge|firefox`: Opens specific browser
  - Environment variable: `MCP_BROWSER`
  - Ideal for SSH sessions, Docker containers, and CI/CD environments

- **YAML Configuration Support**:
  - Load server configuration from YAML files
  - Enhanced command-line transport handling
  - Improved configuration validation

- **Structured Logging**:
  - Handler logging with configurable options and integration
  - Structured logging for handler functions
  - Logger cleanup and enhanced handler implementations

- **Testing Improvements**:
  - Jest configuration and enhanced testing framework
  - Unified test refactoring roadmap with base tester classes
  - Integration tests for low-level view handlers
  - Read-only handler tests for WhereUsed analysis
  - `AuthBrokerFactory` for test configuration

- **Infrastructure & Handlers**:
  - Added `tabletypes` to integrated terminal profiles
  - Handler migration to infrastructure module
  - Basic auth support in MCP destination handling

### Changed
- **Token Refresh Architecture (Breaking)**:
  - Removed legacy `createDestinationAwareConnection()` wrapper (~150 lines)
  - Token refresh now handled internally by `JwtAbapConnection` via DI `ITokenRefresher`
  - `getConnectionForSession()` creates `tokenRefresher` from `AuthBroker` and passes to `createAbapConnection()`
  - Removed all `reset()` calls from 23+ handler files (no longer needed)
  - Removed unused `disposeConnection()` and `getAuthHeaders()` functions
  - Simplified `HandlerContext` to use `IAbapConnection` instead of deprecated `IAbapConnectionExtended`

- **Handler Refactoring**:
  - All handlers updated to utilize `HandlerContext` for connection and logging
  - Standardized import statements across handlers
  - Enhanced error handling and logging across all handlers
  - Replaced direct connection creation with managed connection

- **Configuration Module**:
  - Extracted configuration logic into dedicated module
  - Improved YAML configuration loading and command line parsing
  - Enhanced connection handling and configuration validation

### Fixed
- Network error handling in `createDestinationAwareConnection`
- Handler results properly awaited and errors handled in `BaseMcpServer`
- Basic auth support in MCP destination handling
### Removed
- Legacy test files and deprecated test scripts (85 files)
- Obsolete v2 components from earlier iterations
- Deprecated tools: `update-crudclient-api.js`, `update-handlers-with-tool-definitions.js`, etc.

### Documentation
- Comprehensive documentation for various components and usage scenarios
- MCP Server architecture and implementation roadmap
- Handler refactoring roadmap
- YAML configuration support documentation
- Issue roadmap system for structured issue tracking
- Updated development guidelines

### Dependencies
- `@mcp-abap-adt/interfaces`: `^0.2.3` → `^0.2.6`
  - Removed deprecated `IAbapConnectionExtended` interface
  - Added `ITokenRefresher` interface for DI
- `@mcp-abap-adt/connection`: `^0.2.3` → `^0.2.5`
  - `createAbapConnection()` now accepts 4th parameter `tokenRefresher`
  - `JwtAbapConnection` handles token refresh internally
- `@mcp-abap-adt/auth-providers`: `^0.2.1` → `^0.2.3` (headless mode, cross-platform fixes)
- `@mcp-abap-adt/auth-broker`: `^0.2.4` → `^0.2.9`
  - Added `createTokenRefresher()` factory method
  - Headless mode passthrough
- `@mcp-abap-adt/auth-stores`: `^0.2.5` → `^0.2.8` (EnvFileSessionStore with JWT persistence)
- `@mcp-abap-adt/clients`: `^0.2.4` → `^0.2.5`

## [1.1.29] - 2025-12-08

### Added
- **Parameter Passing Unit Tests Roadmap**: Added comprehensive roadmap for unit tests to verify parameter passing
  - Created `doc/roadmaps/parameter_passing_unit_tests_roadmap.md`
  - Detailed test strategy for verifying all parameters pass correctly from MCP handlers through CrudClient to Builder classes and finally to low-level functions
  - Test implementation plan with 4 phases covering infrastructure, individual object types, and integration tests
  - Test examples for ViewBuilder, CrudClient, and low-level functions
  - Coverage goals (100% for parameter passing) and success criteria
  - Addresses issue where parameters like `transportRequest` can be lost during the call chain

### Documentation
- **Roadmap Documentation**: Added roadmap for future unit test development
  - Comprehensive plan for preventing parameter loss regression
  - Test file structure and organization guidelines
  - Maintenance and CI/CD integration recommendations

## [1.1.28] - 2025-01-XX

### Changed
- **Header Constants Migration**: Replaced all hardcoded header strings with constants from `@mcp-abap-adt/interfaces`
  - All header references now use constants (e.g., `HEADER_SAP_URL`, `HEADER_SAP_AUTH_TYPE`, `HEADER_MCP_DESTINATION`, etc.)
  - Improved type safety and consistency across packages
  - Updated error messages and hints to use header constants
- **Updated dependencies**:
  - `@mcp-abap-adt/header-validator`: `^0.1.6` → `^0.1.7`
    - Added comprehensive header sets documentation
    - Enhanced validation for Basic Auth and UAA refresh token sets
    - All header references migrated to constants from `@mcp-abap-adt/interfaces`
  - `@mcp-abap-adt/interfaces`: `^0.1.1` → `^0.1.2`
    - Added HTTP header constants for all headers used across packages
    - Added header groups and authentication type constants

### Technical
- **Code Quality**: Improved maintainability by centralizing header name definitions
- **Type Safety**: Better compile-time checking for header names

## [1.1.27] - 2025-12-07

### Changed
- **Updated dependencies**:
  - `@mcp-abap-adt/auth-broker`: `^0.1.9` → `^0.1.10`
    - Added constructor validation for stores and tokenProvider parameters
    - Ensures required dependencies are present upon AuthBroker instantiation

## [1.1.26] - 2025-12-06

### Added
- **Comprehensive usage documentation** – Added complete MCP function call documentation:
  - Created `doc/user-guide/usage/` directory with structured documentation
  - **Simple Objects** (22 files): High-level and low-level handlers for 11 object types:
    - Classes, Interfaces, Programs, Function Groups, Function Modules
    - Tables, Structures, CDS Views, Domains, Data Elements, Service Definitions
    - Each object has separate `-high.md` and `-low.md` files with exact MCP call examples
  - **RAP Business Objects** documentation:
    - Complete workflow for creating RAP BO with all components
    - Deferred group activation guide
    - Step-by-step examples with exact MCP function calls
  - All documentation uses compact, laconic format with only exact MCP calls and parameters
  - No unnecessary descriptions, maximum clarity
- **Test syntax checking** – Added `npm run test:check` command:
  - Performs TypeScript syntax check on test files without running tests
  - Uses `tsc --noEmit -p tsconfig.test.json`
  - Helps catch type errors before running tests

### Changed
- **Updated dependencies to latest versions**:
  - `@mcp-abap-adt/adt-clients`: `^0.1.35` → `^0.1.36`
  - `@mcp-abap-adt/auth-broker`: `^0.1.8` → `^0.1.9`
  - `@mcp-abap-adt/auth-providers`: `^0.1.1` → `^0.1.2`
  - `@mcp-abap-adt/auth-stores`: `^0.1.3` → `^0.1.4`
  - `@mcp-abap-adt/connection`: `^0.1.14` → `^0.1.15`
  - `@mcp-abap-adt/header-validator`: `^0.1.4` → `^0.1.6`
  - `@mcp-abap-adt/interfaces`: `^0.1.1` (unchanged)
  - `@mcp-abap-adt/logger`: `^0.1.0` → `^0.1.1`

### Fixed
- **TypeScript type errors in TableLowHandlers.test.ts** – Fixed type inference issues:
  - Corrected `lockSessionForCleanup` variable declaration and usage
  - Fixed type narrowing in catch and finally blocks

## [1.1.25] - 2025-12-12

### Added
- **`--mcp=<destination>` parameter** – Default MCP destination name for auth-broker:
  - Allows using auth-broker (service keys) with stdio and SSE transports
  - When specified, this destination is used when `x-mcp-destination` header is not provided in requests
  - For stdio transport: Server initializes auth-broker with the specified destination at startup
  - For SSE transport: Server uses the specified destination as fallback when header is missing
  - For HTTP transport: Server uses the specified destination as fallback when header is missing
  - Example: `mcp-abap-adt --transport=stdio --mcp=TRIAL`
  - This enables auth-broker usage with stdio and SSE transports, which previously required `.env` file configuration

### Changed
- **Auth-broker support for stdio and SSE transports** – Extended `getOrCreateAuthBroker()` to support stdio and SSE transports:
  - Previously, auth-broker was only available for HTTP/streamable-http transport
  - Now works with all transport types when `--mcp` parameter is specified
  - For stdio: Auth-broker is initialized at server startup with the destination from `--mcp` parameter
  - For SSE: Auth-broker works the same way as HTTP transport (via headers or `--mcp` fallback)

### Fixed
- **`--mcp` parameter now skips `.env` file loading** – When `--mcp` is specified:
  - `.env` file is not automatically loaded (even if it exists in current directory)
  - `.env` file is not considered mandatory for stdio and SSE transports
  - Auth-broker configuration takes precedence over `.env` file
  - This ensures that `--mcp` parameter works correctly without conflicts from `.env` file settings
- **SSE transport with `--mcp` parameter** – Fixed issue where SSE transport was using `.env` configuration instead of auth-broker when `--mcp` was specified:
  - Server now initializes auth-broker at startup for SSE transport when `--mcp` is provided
  - `applyAuthHeaders()` now handles empty headers correctly when `defaultMcpDestination` is set
  - Configuration from auth-broker takes precedence over `.env` file

### Documentation
- Updated `CLI_OPTIONS.md` with `--mcp` parameter documentation and examples
- Updated `CLIENT_CONFIGURATION.md` with information about using `--mcp` parameter for stdio and SSE transports
- Added examples for Cline configuration with stdio transport and `--mcp` parameter
- Updated help text in both `src/index.ts` and `bin/mcp-abap-adt.js` with `--mcp` parameter information

## [1.1.24] - 2025-12-02

### Changed
- **Safe session storage by default** – Session data is now stored in-memory using `SafeSessionStore` by default:
  - Session tokens are no longer persisted to disk by default (secure by default)
  - Session data is lost after server restart (requires re-authentication)
  - Use `--unsafe` flag to enable file-based session storage (legacy behavior)
  - File-based storage (`UnixFileSessionStore`/`WindowsFileSessionStore`) is only used when `--unsafe` is specified

### Added
- **`--unsafe` flag** – Enables file-based session storage (persists tokens to disk):
  - When specified, session data is saved to platform-specific locations:
    - Unix: `~/.config/mcp-abap-adt/sessions/{destination}.env`
    - Windows: `%USERPROFILE%\Documents\mcp-abap-adt\sessions\{destination}.env`
  - Can be set via environment variable: `MCP_UNSAFE=true`
  - Use this flag if you need session persistence across server restarts

### Dependencies
- Updated `@mcp-abap-adt/auth-broker` to `^0.1.5`:
  - Benefits from new `SafeSessionStore` implementation (in-memory, secure)
  - Updated to use new `ISessionStore` interface (replaces `SessionStore`)

## [1.1.23] - 2025-12-02

### Fixed
- **Help text correction** – fixed incorrect help message for `x-mcp-destination` header:
  - Removed incorrect statement that `x-mcp-destination` requires `x-sap-url` header
  - Updated help text to correctly state that URL is automatically derived from service key (same as `x-sap-destination`)
  - Help text now accurately reflects that `x-sap-url` is not required and will be ignored if provided

## [1.1.22] - 2025-12-01

### Dependencies
- Updated `@mcp-abap-adt/adt-clients` to `^0.1.33`:
  - Benefits from optimized CSRF token endpoint (`/sap/bc/adt/core/discovery`)
  - Faster connection initialization for all CRUD operations
- Updated `@mcp-abap-adt/auth-broker` to `^0.1.4`:
  - Benefits from optimized CSRF token endpoint in connection layer
  - Faster authentication flows when managing JWT tokens

### Added
- **ABAP Unit class test tools**: Added `[low-level]` handlers to cover the new CrudClient APIs for class test includes and ABAP Unit orchestration:
  - `LockClassTestClassesLow`, `UpdateClassTestClassesLow`, `UnlockClassTestClassesLow`, `ActivateClassTestClassesLow`
  - `RunClassUnitTestsLow`, `GetClassUnitTestStatusLow`, `GetClassUnitTestResultLow`
  - All new tools live in `class/low/` and are registered with the server and documentation generator.
- **Package creation options**: `CreatePackage` (high- and low-level) now accepts optional `package_type`, `software_component`, `transport_layer`, `application_component`, and `responsible` parameters and forwards them directly to `CrudClient`, enabling Cloud systems to pass values such as `ZLOCAL` while keeping the transport layer empty.

## [1.1.21] - 2025-12-01

### Fixed
- **x-mcp-destination validation** – fixed issue where `x-mcp-destination` header was incorrectly requiring `x-sap-url`:
  - `x-mcp-destination` now works identically to `x-sap-destination` - URL is automatically derived from service key
  - `x-sap-url` is now optional for `x-mcp-destination` (and will be ignored with a warning if provided)
  - Fixed issue on Windows where `x-mcp-destination` was being ignored
  - Updated header validator to check headers in both lowercase and original case for better compatibility

### Added
- **Custom auth-broker path** – added `--auth-broker-path` command-line option:
  - Allows specifying custom base path for service keys and sessions
  - Automatically creates `service-keys` and `sessions` subdirectories in the specified path
  - Example: `--auth-broker-path=~/prj/tmp/` uses `~/prj/tmp/service-keys/` and `~/prj/tmp/sessions/`
  - Directories are created automatically if they don't exist
  - Can be used together with `--auth-broker` flag

- **Automatic directory creation** – service keys and sessions directories are now created automatically:
  - Directories are created at server startup if they don't exist
  - Prevents errors when saving sessions for the first time
  - Works for both default platform paths and custom `--auth-broker-path`

- **Enhanced startup information** – improved auth-broker path display at server startup:
  - Shows all search paths for service keys (in order of priority)
  - Shows all save paths for sessions
  - Formatted with clear visual separators for better readability
  - Only displayed when `--auth-broker` flag is used

- **Diagnostic logging** – added platform-aware logging for better debugging:
  - Logs platform information when processing authentication headers
  - Logs all header keys that start with `x-sap` or `x-mcp`
  - Logs search paths when creating AuthBroker instances
  - Helps diagnose issues on different platforms (especially Windows)

### Changed
- **Header validation logic** – improved validation order and case handling:
  - `x-mcp-destination` is now checked immediately after `x-sap-destination`, regardless of `x-sap-url` presence
  - Added case-insensitive header checking for better compatibility
  - Both `x-sap-destination` and `x-mcp-destination` now check headers in both lowercase and original case

- **Documentation updates** – comprehensive documentation improvements:
  - Added `--auth-broker-path` parameter documentation in help text
  - Updated `CLIENT_CONFIGURATION.md` with custom path examples
  - Updated `INSTALLATION.md` with new command-line option
  - Updated `SERVICE_KEY_SETUP.md` with custom path usage examples
  - Added Cline configuration example in help text

### Dependencies
- **Updated `@mcp-abap-adt/auth-broker` to `^0.1.3`** – upgraded to latest version
- **Updated `@mcp-abap-adt/header-validator` to `^0.1.3`** – upgraded to latest version

## [1.1.20] - 2025-12-01

### Changed
- **Help documentation improvements** – updated help messages with detailed instructions for saving service keys:
  - Added platform-specific instructions for Linux, macOS, and Windows
  - Replaced example JSON structure with instructions to copy service key from SAP BTP
  - Fixed backslash escaping in Windows PowerShell commands
  - Updated both launcher help (`bin/mcp-abap-adt.js`) and server help (`src/index.ts`)
  - Updated documentation files: `SERVICE_KEY_SETUP.md` and `CLIENT_CONFIGURATION.md`

## [1.1.19] - 2025-11-30

### Changed
- **Handler refactoring** – migrated handlers to use `CrudClient` and `SharedBuilder` from `@mcp-abap-adt/adt-clients`:
  - `handleSearchObject` now uses `SharedBuilder.search()` instead of manual URL construction
  - Eliminates redundant URL concatenation and potential duplication errors
  - Better code reuse and consistency across handlers

- **URL handling simplification** – removed unnecessary URL cleaning logic:
  - URLs from `.env` files and service keys are expected to be clean
  - Removed aggressive URL cleaning that was causing issues
  - Only basic trimming is performed where needed

- **Transport-specific auth-broker handling** – `auth-broker` is now ignored for `stdio` and `sse` transports:
  - AuthBroker initialization is skipped for non-HTTP transports
  - Prevents unnecessary errors and resource usage
  - `.env` file is used directly for `stdio` and `sse` transports

### Fixed
- **URL duplication in stdio transport** – fixed incorrect URL formation when using `stdio` transport:
  - Resolved `getaddrinfo ENOTFOUND ...comhttps` errors
  - Proper URL handling in connection initialization
  - Correct `.env` file parsing for `stdio` mode

### Added
- **Lazy AuthBroker initialization** – AuthBroker instances are now created on-demand per destination:
  - AuthBroker is only created when a destination is actually needed (not at server startup)
  - Each destination gets its own AuthBroker instance, cached in a map for reuse
  - Reduces memory usage and startup time when auth-broker is not needed
  - Default AuthBroker instance for non-destination requests

- **Improved method filtering** – only `tools/call` requires SAP configuration:
  - All other MCP methods (`tools/list`, `tools/get`, `initialize`, `ping`, `notifications/initialized`, etc.) work without SAP config
  - Prevents unnecessary authentication errors for metadata requests
  - Better separation between metadata operations and actual tool execution

### Changed
- **AuthBroker instance management** – switched from single instance to per-destination map:
  - `authBrokers` map stores AuthBroker instances keyed by destination name
  - `defaultAuthBroker` for requests without specific destination
  - Lazy initialization via `getOrCreateAuthBroker()` method
  - Better isolation between different destinations

- **Platform store imports** – fixed ES module compatibility:
  - Replaced `require()` with static imports in `getPlatformStores()`
  - Fixes "UnixFileSessionStore is not a constructor" error
  - Proper ES module support for platform-specific stores

### Fixed
- **ES module compatibility** – fixed "UnixFileSessionStore is not a constructor" error:
  - Changed `getPlatformStores()` to use static imports instead of `require()`
  - Properly handles ES module exports for Unix/Windows store implementations
  - AuthBroker now correctly initializes on Unix systems

- **Request processing logic** – improved handling of requests that don't require SAP connection:
  - Only `tools/call` method triggers SAP configuration validation
  - All other methods bypass authentication checks
  - Prevents false errors for metadata and initialization requests

## [1.1.17] - 2025-11-28

### Added
- **Cross-platform session storage** – optional persistent session management:
  - Session storage now disabled by default (stateless mode)
  - Enable via `MCP_ENABLE_SESSION_STORAGE=true` environment variable
  - Custom session directory via `MCP_SESSION_DIR=/path/to/sessions`
  - Platform-specific defaults: Windows temp dir, `/tmp` on Linux, `/var/folders` on macOS
  - Prevents `ENOENT` errors when running from different working directories

- **Cline configuration documentation** – comprehensive setup guide:
  - Created `doc/installation/CLINE_CONFIGURATION.md` with detailed configuration for all transport types
  - Added example configs in `doc/installation/examples/` for NPX, global install, and local development
  - Platform-specific notes for macOS, Linux, and Windows
  - Session storage configuration examples and best practices
  - Troubleshooting guide for common connection issues

- **Cross-platform fixes documentation** – created `doc/development/CROSS_PLATFORM_FIXES.md`:
  - Documented dotenv removal and stdio transport fixes
  - Cross-platform path handling with `os.tmpdir()` and `path.join()`
  - Platform-specific session storage locations
  - Testing instructions for all three transports (stdio, HTTP, SSE)

### Changed
- **Session storage architecture** – improved reliability and cross-platform support:
  - Moved from relative `.sessions` path to absolute paths using `os.tmpdir()`
  - Session storage now optional and controlled by environment variables
  - Removed `FileSessionStorage` usage from individual handlers (e.g., `handleDeletePackage`)
  - All session management now centralized in connection manager (`utils.ts`)

- **Environment variable documentation** – comprehensive env var reference:
  - Added table of all available environment variables in Cline configuration docs
  - Documented `MCP_ENABLE_SESSION_STORAGE` and `MCP_SESSION_DIR` usage
  - Platform-specific default values and examples
  - Guidance on when to enable/disable session storage

### Fixed
- **Session directory creation errors** – fixed `ENOENT: no such file or directory, mkdir '/.sessions'`:
  - Replaced relative `.sessions` path with absolute paths
  - Session directory now uses OS-specific temp directory by default
  - Works correctly when running as global npm package or via npx
  - No longer depends on current working directory

- **Handler session management** – simplified connection handling:
  - Removed custom `FileSessionStorage` creation in `handleDeletePackage`
  - Deprecated `force_new_connection` parameter (now ignored)
  - All connections use centralized session management
  - Restart server to force new session instead of per-handler sessions

### Dependencies
- No dependency changes in this release

## [1.1.16] - 2025-01-XX

### Removed
- **dotenv dependency** – completely removed `dotenv` package from dependencies:
  - Eliminated `dotenv` as a dependency to prevent stdout pollution in stdio mode
  - Resolved `"[dotenv@17."... is not valid JSON` error that was breaking stdio transport
  - Server now uses manual `.env` file parsing for all transport modes

### Changed
- **.env file parsing** – replaced `dotenv` library with manual parsing:
  - Manual `.env` file parsing for all transport modes (stdio, http, sse)
  - Supports both Unix (`\n`) and Windows (`\r\n`) line endings
  - Handles comments, quoted values, and empty lines correctly
  - Cross-platform compatible (works on Linux, Windows, macOS)
  - No external dependencies for environment variable loading

- **stdio mode auto-detection** – improved stdio mode detection:
  - Auto-detects stdio mode when `stdin` is not a TTY (piped by MCP Inspector or other tools)
  - Checks `!process.stdin.isTTY` in addition to command-line arguments and environment variables
  - Allows seamless connection from MCP Inspector and other stdio-based clients without explicit `--transport=stdio` flag

- **stderr handling in stdio mode** – restored stderr for error logging:
  - Following reference implementation pattern, stderr is now available for error logging in stdio mode
  - stdout remains reserved exclusively for MCP JSON-RPC protocol
  - console.error() and console.warn() now work correctly in stdio mode (write to stderr)

### Fixed
- **stdio transport connection** – fixed issue where server was not connecting properly in stdio mode:
  - Server now correctly detects stdio mode when launched by MCP Inspector
  - Tools are properly registered and available when connecting via stdio
  - Resolved connection issues that prevented tools from being listed

### Dependencies
- Updated `@mcp-abap-adt/connection` to `^0.1.12`:
  - Connection package no longer reads `.env` files or depends on `dotenv`
  - Consumers must pass `SapConfig` directly to connection constructors
- Updated `@mcp-abap-adt/adt-clients` to `^0.1.27`:
  - Updated to work with connection@0.1.12
  - Fixed example scripts to use manual `.env` parsing

## [1.1.15] - 2025-01-27

### Fixed
- **Git tag management** – fixed issues with release tag creation and management:
  - Corrected tag placement on the latest commit with CHANGELOG updates
  - Ensured proper tag synchronization between local and remote repositories
  - Fixed tag deletion and recreation workflow for release management

## [1.1.14] - 2025-01-27

### Added
- **Command-line flags --version/-v and --help/-h** – added support for standard command-line flags:
  - `--version` or `-v` – displays package version and exits
  - `--help` or `-h` – displays help message and exits
  - Flags are processed before any other initialization, allowing quick version/help checks

### Changed
- **.env file search logic** – improved .env file discovery and loading:
  - **Search location:** Now searches for `.env` file only in the current working directory (where the command is executed)
  - **No recursive search:** Removed fallback searches in parent directories or project root
  - **Explicit path support:** Still supports `--env=/path/to/.env` or `MCP_ENV_PATH` environment variable for custom locations
  - **Cross-platform paths:** Uses `path.resolve()` and `path.join()` for proper path handling on Windows, Linux, and macOS

- **Transport mode and .env file relationship** – refined logic for transport mode selection and .env file requirements:
  - **Default behavior:** If transport is not explicitly specified and no `.env` file is found, server starts in HTTP mode (no .env required)
  - **Explicit transport with .env:** If transport is explicitly set to `stdio` or `sse` but `.env` file is missing, server exits with clear error message
  - **Explicit transport without .env:** If transport is explicitly set to `http` or `streamable-http`, server starts without .env file (as expected)
  - **Error messages:** Improved error messages that clearly indicate what transport mode requires .env file and how to specify custom .env location

### Fixed
- **Cross-platform compatibility** – ensured all file path operations work correctly on Windows, Linux, and macOS:
  - All path operations use Node.js `path` module methods (`path.join()`, `path.resolve()`, `path.isAbsolute()`)
  - Proper handling of Windows path separators (`\`) vs Unix path separators (`/`)
  - Version reading from `package.json` uses cross-platform path resolution

## [1.1.13] - 2025-01-27

### Fixed
- **Handler parameter schemas alignment with CrudClient** – comprehensive fix to ensure all handler input schemas match actual CrudClient method parameters:
  - **Data Element handlers:**
    - Added `type_name` parameter to `handleCreateDataElement` schema (was missing but used in code)
    - Added `search_help`, `search_help_parameter`, `set_get_parameter` to `handleUpdateDataElement` schema (now properly passed to builder)
    - Updated field label descriptions to clarify they are applied during update step after creation
  - **Domain handlers:**
    - Removed unsupported parameters from `handleCreateDomain` low-level handler: `domain_type`, `application`, `master_system`, `responsible`
  - **Program handlers:**
    - Removed `master_system` and `responsible` from both high and low-level handlers (these are set automatically by system)
  - **Class handlers:**
    - Removed `master_system` and `responsible` from high-level handler schema (set automatically by system)
    - Removed `master_system` and `responsible` from low-level handler schema and code
  - **Interface handlers:**
    - Removed `master_system` and `responsible` from both high and low-level handlers (set automatically by system)
  - **Structure, View, Table handlers:**
    - Removed `master_system` and `responsible` from low-level create handlers (set automatically by system)
  - **Behavior Definition, Metadata Extension handlers:**
    - Removed `master_system` and `responsible` from low-level create handlers (set automatically by system)
  - **Impact:** All handler schemas now accurately reflect what parameters are actually supported and used by CrudClient methods, preventing confusion and ensuring correct API usage

### Changed
- **Data Element handlers – search help support** – enhanced data element handlers to support search help configuration:
  - `handleCreateDataElement` now accepts `search_help`, `search_help_parameter`, `set_get_parameter` parameters
  - `handleUpdateDataElement` now accepts `search_help`, `search_help_parameter`, `set_get_parameter` parameters
  - These parameters are properly passed through to `DataElementBuilder` and included in update operations
  - Enables full configuration of search help and parameter settings for data elements

### Dependencies
- **Updated `@mcp-abap-adt/adt-clients` to `^0.1.26`** – upgraded to latest version which includes:
  - Added `searchHelp`, `searchHelpParameter`, `setGetParameter` to `DataElementBuilderConfig`
  - Updated `DataElementBuilder.update()` to pass search help parameters to `UpdateDataElementParams`
  - Full support for search help configuration in data element operations

## [1.1.11] - 2025-11-28

### Fixed
- **DomainHighHandlers - Update workflow detection bug** – fixed critical issue where domain update operations were incorrectly using CREATE workflow instead of UPDATE workflow:
  - **Root cause:** `DomainBuilder.update()` method determines which workflow to use (CREATE vs UPDATE) by checking if `this.state.createResult` exists. When `CrudClient.getDomainBuilder()` reuses a builder instance from a previous `createDomain()` call, the builder still has `createResult` in its state, causing `update()` to incorrectly use CREATE workflow (`upload()` function) instead of UPDATE workflow (`updateDomain()` function).
  - **Solution:** Modified `handleUpdateDomain` to pass `packageName` directly to `lockDomain()` call, ensuring the builder is created with correct configuration from the start. This prevents builder reuse issues and ensures proper workflow detection.
  - **Additional fix:** Removed redundant validation step from `handleUpdateDomain` handler. The validation was checking if domain exists, but `lockDomain()` will fail if domain doesn't exist anyway, making the validation step unnecessary and potentially causing confusion.
  - **Impact:** Domain update operations now correctly use UPDATE workflow for existing domains, preventing "Domain already exists" errors that were occurring when the system tried to create an already-existing domain.

### Changed
- **DomainHighHandlers test logging** – completely refactored test logging system for better information density and clarity:
  - **Removed verbose `debugLog()` system** – eliminated all `debugLog()` calls that were cluttering test output with verbose JSON structures and nested data objects
  - **Introduced concise logging** – replaced with simple, informative `console.log()` statements that provide clear, actionable information:
    - Clear operation names (e.g., "High Create: Creating domain...", "High Update: Updating domain...")
    - Success/failure status with object names
    - Skip reasons when tests are skipped
    - Visual infographics (emojis) for quick visual scanning of test output
  - **Simplified error handling** – removed redundant try-catch blocks and verbose error logging, now relies on Jest's native error handling which provides better stack traces
  - **More informative output** – each log statement now provides essential information (operation type, object name, status) without JSON noise
  - **Consistent with other tests** – matches logging patterns used in BehaviorDefinitionHighHandlers, PackageHighHandlers, and other high-level handler tests
  - **Better maintainability** – removed ~50 lines of verbose debug logging code, making tests easier to read and maintain
  - **Improved debugging** – concise logs make it easier to identify which operation failed and why, without scrolling through JSON dumps

### Dependencies
- **Updated `@mcp-abap-adt/adt-clients` to `^0.1.25`** – upgraded to latest version which includes:
  - Improved `DomainBuilder.update()` workflow detection logic
  - Better handling of CREATE vs UPDATE workflow selection based on builder state
  - Enhanced error messages for domain operations

### Documentation
- **Test Issues Roadmap** – comprehensive update to development roadmap:
  - **Issue #10 (DomainHighHandlers)** – changed status from "Expected Skip" to "Fixed" with detailed explanation
  - **Updated statistics:** 8 fixed issues (was 7), 1 expected skip (was 3)
  - **Added detailed problem analysis:** Documented root cause, solution approach, and code changes
  - **Improved issue tracking:** Better categorization of issues vs expected skips vs cloud limitations

### Development Process
- **Issue Roadmap System** – introduced systematic problem analysis and resolution tracking:
  - **New workflow:** Test failures are now systematically analyzed and documented in `doc/development/TEST_ISSUES_ROADMAP_*.md`
  - **Issue classification:** Problems are categorized as Simple (⚡) or Complex (🔍), with clear distinction between real issues and expected skips
  - **Problem analysis:** Each issue includes detailed error messages, root cause analysis, solution approach, and code references
  - **Progress tracking:** Roadmap maintains statistics on fixed vs pending vs expected issues, providing clear visibility into test suite health
  - **Solution documentation:** All fixes are documented with code references, making it easier to understand what was changed and why
  - **Continuous improvement:** Roadmap is updated after each test run, ensuring it reflects current state and helps prioritize future work
  - **Benefits:** Enables faster problem resolution, prevents duplicate work, and provides historical context for similar issues

## [1.1.10] - 2025-11-27

### Added
- **Behavior Implementation integration tests** – added comprehensive integration tests for Behavior Implementation handlers:
  - `BehaviorImplementationLowHandlers.test.ts` – full workflow test: Validate → Create → Check → Lock → Update → Unlock → Activate
  - `BehaviorImplementationHighHandlers.test.ts` – high-level handler test: CreateClass → Update implementations include → DeleteClass
  - Both tests include detailed step-by-step logging for better visibility and debugging
  - Tests use `implementationCode` parameter for custom implementations include code
  - Proper cleanup logic ensures test objects are deleted only if successfully created
- **Test configuration parameter for Behavior Implementation** – added `implementation_code` parameter:
  - Separate parameter for updating implementations include (local handler class) in low-level handler tests
  - `update_source_code` parameter for high-level handler tests
  - Updated test templates with correct implementation code structure
  - Improved test configuration clarity and maintainability

### Changed
- **Behavior Implementation HighHandlers test** – simplified test implementation:
  - Removed manual session state management (save/restore) – CrudClient now manages session internally
  - Removed low-level handler imports (`handleLockClass`, `handleUnlockClass`, `handleActivateClass`)
  - Test now uses only CrudClient methods for lock → update → unlock → activate workflow
  - Aligns with high-level handler pattern where each handler manages its own session and lock/unlock operations
- **Behavior Implementation handlers** – updated to use types from `@mcp-abap-adt/adt-clients`:
  - All handler parameter types now imported from `adt-clients` package
  - Ensures type consistency across handlers and client library
  - `handleCreateBehaviorImplementation` now correctly uses `BehaviorImplementationBuilderConfig` type

### Fixed
- **Behavior Implementation test configuration** – fixed test configuration for managed behavior definitions:
  - Removed `read FOR READ` method from implementation code examples in `test-config.yaml` and `test-config.yaml.template`
  - For managed behavior definitions, `read` method is auto-generated and should not be included in custom implementation code
  - Updated both low-level and high-level test configurations with correct implementation code structure
  - Tests now correctly handle managed behavior implementation classes without superfluous `read` method errors

## [1.1.10] - 2025-11-26

### Added
- **Client Connection Isolation**: Implemented per-session connection isolation to prevent data mixing between different clients
  - Each client session now maintains its own isolated SAP connection based on `sessionId` and configuration hash
  - Connections are cached per unique combination of `sessionId` + `sapUrl` + authentication parameters
  - Uses `AsyncLocalStorage` to pass session context to handlers, ensuring each request uses the correct connection
  - Prevents race conditions where concurrent requests from different clients could overwrite each other's connection settings
  - Backward compatible: falls back to global connection cache for non-HTTP transports (stdio)

- **Non-Local Connection Restrictions**: Added security restrictions for non-local connections
  - **SSE Transport**: Always restricted to localhost connections only (127.0.0.1, ::1, localhost)
  - **HTTP Transport**: Non-local connections are restricted when:
    - `.env` file exists (was found at startup)
    - AND request does not include SAP connection headers (`x-sap-url`, `x-sap-auth-type`)
  - Non-local connections with SAP headers are allowed (enables multi-tenant scenarios)
  - Local connections are always allowed regardless of `.env` file presence
  - Clear error messages guide users when connections are rejected

### Changed
- **Connection Management**: Refactored `getManagedConnection()` to support session-based connection caching
  - Added `generateConnectionCacheKey()` function to create unique cache keys from sessionId and config signature
  - Implemented `getConnectionForSession()` to retrieve or create session-specific connections
  - Added automatic cleanup of old connection cache entries (older than 1 hour)
  - Each session uses unique `sessionId` for its `AbapConnection` to prevent session mixing

- **Session Tracking**: Enhanced `streamableHttpSessions` to store SAP configuration per session
  - Added `sapConfig` field to session objects to track configuration per client
  - `applyAuthHeaders()` now stores configuration in session object
  - Session cleanup automatically removes associated connection from cache

### Security
- **Connection Isolation**: Prevents one client from receiving another client's data when multiple clients connect to different SAP systems
- **Access Control**: Restricts non-local access when `.env` file is present, requiring explicit SAP headers for remote connections

## [1.1.9] - 2025-11-24

### Added
- **DDLX (Metadata Extension) Management Tools**:
  - `CreateMetadataExtension`: Create new ABAP Metadata Extensions (DDLX) with automatic activation
  - `UpdateMetadataExtension`: Update source code of existing Metadata Extensions
  - Full CRUD workflow: Create → Lock → Check → Unlock → Activate
  - Support for transport request validation
  - Integrated with CrudClient API for consistent behavior

- **BDEF (Behavior Definition) Management Tools**:
  - `CreateBehaviorDefinition`: Create new ABAP Behavior Definitions (BDEF) with support for Managed, Unmanaged, Abstract, and Projection implementation types
  - `UpdateBehaviorDefinition`: Update source code of existing Behavior Definitions
  - Full CRUD workflow: Create → Lock → Check → Unlock → Activate
  - Support for root entity specification and implementation type selection
  - Transport request validation integrated
- **Full Low-Level CRUD Coverage**:
  - Added dedicated `create`, `lock`, `unlock`, `check`, `validate`, `delete`, and `update` handlers for classes, programs, interfaces, function groups/modules, domains, data elements, packages, tables, views, structures, transports, and more to cover every `CrudClient` method.
  - Each handler now has a consistent naming scheme (`CreateX`, `UpdateX`, etc.) to match the high-level counterparts.

- **System Management Tools**:
  - `GetInactiveObjects`: Retrieve list of inactive ABAP objects (objects that have been modified but not activated)
  - Provides count and detailed list of objects waiting for activation
  - Useful for monitoring development progress and identifying objects requiring attention

### Changed
- **Handler Organization Refactoring**: All handlers reorganized into categorized subdirectories with explicit `high/`, `low/`, and `readonly/` layers for better maintainability. Each low-level handler description now starts with `[low-level]`, and every read handler was moved to the new `readonly/` folders and tagged `[read-only]`. This improves discoverability, enforces single-responsibility boundaries, and makes it clear which tools mutate SAP data.
  - `bdef/` - Behavior Definition handlers (GetBdef, CreateBehaviorDefinition, UpdateBehaviorDefinition)
  - `class/` - Class handlers (GetClass, CreateClass, UpdateClass, ValidateClass, CheckClass)
  - `common/` - Common handlers (ActivateObject, DeleteObject, CheckObject, LockObject, UnlockObject, ValidateObject)
  - `data_element/` - Data Element handlers (GetDataElement, CreateDataElement, UpdateDataElement)
  - `ddlx/` - Metadata Extension handlers (CreateMetadataExtension, UpdateMetadataExtension)
  - `domain/` - Domain handlers (GetDomain, CreateDomain, UpdateDomain)
  - `enhancement/` - Enhancement handlers (GetEnhancements, GetEnhancementImpl, GetEnhancementSpot)
  - `function/` - Function handlers (GetFunction, GetFunctionGroup, CreateFunctionGroup, CreateFunctionModule, UpdateFunctionModule, ValidateFunctionModule, CheckFunctionModule)
  - `include/` - Include handlers (GetInclude, GetIncludesList)
  - `interface/` - Interface handlers (GetInterface, CreateInterface, UpdateInterface)
  - `package/` - Package handlers (GetPackage, CreatePackage)
  - `program/` - Program handlers (GetProgram, CreateProgram, UpdateProgram)
  - `search/` - Search handlers (SearchObject, GetObjectsByType, GetObjectsList)
  - `structure/` - Structure handlers (GetStructure, CreateStructure)
  - `system/` - System handlers (GetTypeInfo, GetTransaction, GetSqlQuery, GetWhereUsed, GetObjectInfo, GetSession, GetAbapAST, GetAbapSemanticAnalysis, GetAbapSystemSymbols, GetAllTypes, GetObjectStructure, GetObjectNodeFromCache, GetInactiveObjects)
  - `table/` - Table handlers (GetTable, GetTableContents, CreateTable, ValidateTable, CheckTable)
  - `transport/` - Transport handlers (GetTransport, CreateTransport)
  - `view/` - View handlers (GetView, CreateView, UpdateView)
  - This reorganization improves code navigation, reduces merge conflicts, and makes the codebase more maintainable

- **Dependencies Updated**:
  - `@mcp-abap-adt/adt-clients`: ^0.1.9 → ^0.1.12
  - `@mcp-abap-adt/connection`: ^0.1.4 → ^0.1.9
  - Updated to leverage new CrudClient methods for DDLX and BDEF operations

- **Index and Tools Registry Updates**:
  - `src/index.ts`: Updated all handler imports to reflect new subdirectory structure
  - `src/lib/toolsRegistry.ts`: Updated tool definitions imports to match new handler locations
  - All 81 handler files moved and imports updated consistently
- **Tooling Improvements**:
  - `tools/generate-tools-docs.js` now outputs a navigation tree that mirrors the document structure, separates high-/low-/read-only tools, and adds summary counts for each level.
  - `doc/user-guide/AVAILABLE_TOOLS.md` regenerated to include the new navigation, level-specific anchors, and the `[read-only]` marker.
  - Test suite, configs, and helper scripts updated to follow the new directory layout and renamed high-level handlers (`UpdateClass`, `UpdateProgram`, etc.).
- **Low-Level Tool Names**:
  - Every low-level handler now advertises a unique MCP tool name suffixed with `Low` (e.g., `CreateClassLow`, `UpdateDomainLow`, `LockPackageLow`). This prevents `Tool <name> is already registered` errors when both low/high versions exist and keeps the server compatible with clients that look up tools by name.

### Documentation
- Added `implementation_plan.md`: Plan for future refactoring of read handlers to `src/readers` directory
- Removed `roadmap.md`: Work items are complete, so the standalone roadmap is no longer required

## [1.1.8] - 2025-11-24

_Documentation for this tag is intentionally minimal; see the Git tag `v1.1.8` for its exact contents._

## [1.1.6] - 2025-11-21

### Documentation
- **Comprehensive CLI documentation**: Added detailed documentation for all command line options and configuration
  - Updated README.md with global installation guide and CLI usage examples
  - Enhanced INSTALLATION.md with complete CLI options reference
  - Created new CLI_OPTIONS.md with comprehensive command line reference
  - Documented environment file priority and auto-discovery behavior
  - Added troubleshooting section for common CLI issues

## [1.1.5] - 2025-11-21

### Added
- **--help flag**: Added comprehensive help message showing all CLI options, environment variables, and usage examples
  - Shows transport options (stdio, http, sse)
  - Lists all HTTP and SSE configuration options
  - Documents SAP connection environment variables
  - Includes practical usage examples

### Fixed
- **Global installation .env loading**: Fixed .env file discovery for globally installed packages
  - Now correctly prioritizes `process.cwd()/.env` (user's working directory) over package directory
  - Works correctly when installed via `npm install -g`
  - Better error messages showing current directory and suggesting --env flag
- **--env argument parsing**: Fixed custom .env file path support
  - Both `--env=/path/to/.env` and `--env /path/to/.env` formats now work correctly
  - Relative paths are resolved from current working directory
  - Clear feedback messages showing which .env file is being used
- **Runtime dependencies**: Moved `dotenv` from devDependencies to dependencies
  - Fixes "Cannot find module 'dotenv'" error when installed globally
  - Ensures all runtime dependencies are available in production

### Changed
- **All handlers refactored to use CrudClient** – replaced Builder pattern with unified CrudClient API
  - **18 handlers converted**: Create (Program, DataElement, Domain, FunctionGroup, FunctionModule, Package, Structure, Table, Transport, View), Update (ClassSource, DataElement, InterfaceSource), Check (Class, FunctionModule, Table, Object), Validate (Class, Object), Lock/Unlock (Object)
  - Removed direct Builder instantiation from all handlers
  - All CRUD operations now use CrudClient methods (createProgram, lockClass, updateInterface, etc.)
  - Session ID no longer exposed - internal to CrudClient implementation
  - Simplified error handling with try-catch around lock/update/unlock sequences

### Fixed
- **utils.ts deprecated methods** – added TODO comments for missing ReadOnlyClient methods
  - `fetchNodeStructure()` - marked for future implementation
  - `getSystemInformation()` - marked for future implementation
  - Both throw errors with clear TODO messages instead of attempting non-existent method calls

## [1.1.3] - 2025-11-21

### Added
- **Parameter Optionality Sync Tool**: Created `tools/sync-optional-from-interfaces.js` to extract optional parameter information from TypeScript interfaces
  - Extracts required vs optional fields from `@mcp-abap-adt/adt-clients` builder interfaces
  - Provides single source of truth for parameter optionality
  - Prevents drift between TypeScript interfaces and MCP tool definitions
  - Documentation added in `doc/development/SYNC_OPTIONAL_PARAMS.md`

### Changed
- **CreateDomain Handler**: Synced parameter optionality with `DomainBuilderConfig` interface
  - Only `domain_name` is required (was incorrectly requiring `package_name`)
  - Marked all optional parameters with `(optional)` prefix in descriptions
  - Ensures consistency with TypeScript interface definitions

## [1.1.2] - 2025-11-21

### Fixed
- **STDIO Transport**: Fixed STDIO transport broken by mixing old `Server` and new `McpServer` APIs
  - Removed legacy `Server` class and `setupHandlers()` method
  - Unified all transports (STDIO, HTTP, SSE) to use single `McpServer` instance
  - Fixed STDIO connection to use `mcpServer.server.connect(transport)` pattern
  - Removed unused imports: `Server`, `CallToolRequestSchema`, `ListToolsRequestSchema`

### Added
- **SSE Development Tool**: Created `tools/dev-sse.js` for proper SSE server development workflow
  - Launches SSE server on port 3001 (default)
  - Automatically starts MCP Inspector with correct SSE endpoint (`http://localhost:3001/sse`)
  - Mirrors `dev-http.js` functionality for consistent development experience
  - Updated `npm run dev:sse` to use new development script

## Legacy history (pre-fork upstream: mario-andreschak/mcp-abap-adt)

> The entries below predate this fork's version renumbering and were never assigned release numbers under `fr0ster/mcp-abap-adt`. They are retained verbatim for provenance. Version numbers here (1.4.0 and below) belong to the original project and intentionally overlap with the renumbered releases above.

> Package-specific changes (e.g., `@mcp-abap-adt/adt-clients`) are tracked in their respective repositories and npm packages.

### Changed
- **Dependencies**: Project now uses published npm packages instead of local workspace dependencies:
  - `@mcp-abap-adt/adt-clients` and `@mcp-abap-adt/connection` are now installed from npm
  - Removed workspace configuration and git submodules
  - Updated documentation to reflect npm package usage

### Added
- **Documentation Restructure**:
  - New platform-specific installation guides: `INSTALL_WINDOWS.md`, `INSTALL_MACOS.md`, `INSTALL_LINUX.md`
  - Main entry point: `INSTALLATION.md` with quick links to platform guides
  - SSE/HTTP transport mode documentation for web-based clients
  - nvm (Node Version Manager) as recommended installation method for all platforms
  - Server transport modes documentation: stdio (default for Cline/Cursor) and SSE/HTTP (for web interfaces)
  - SSE server options: `--sse-port`, `--sse-host`, `--sse-allowed-origins`, `--sse-enable-dns-protection`
  - Examples for running server in SSE mode: `npm run start:sse`, `npm run start:http`
- **Transport Request Validation**:
  - New utility function `validateTransportRequest()` for consistent validation across all Create handlers
  - Transport request is now optional for `$TMP` (local) package only
  - Transport request is required for all transportable (non-`$TMP`) packages
  - Clear error messages guide users to use `package_name: "$TMP"` for local development
  - Test configuration updated with `$TMP` example in `test-config.yaml.template`
  - Note: `$TMP` is the only local package in SAP - each user has their own `$TMP`
- **Domain Management Tools**:
  - `GetDomain`: Retrieve ABAP domain structure and properties
  - `CreateDomain`: Create new ABAP domains with automatic activation
  - Simplified workflow: POST with all properties + Activate + Verify
  - SAP handles locking automatically on transport
  - Full test coverage with `test-create-domain.js` and `test-get-domain.js`
- **Data Element Management Tools**:
  - `GetDataElement`: Retrieve ABAP data element information including type definition, field labels, and metadata
  - `CreateDataElement`: Create new ABAP data elements with domain references and field labels
  - Simplified workflow: POST with full body + Activate + Verify (similar to CreateDomain)
  - Support for all field labels: short (10), medium (20), long (40), heading (55)
  - Support for search help, change document, and other data element properties
  - Full test coverage with `test-create-data-element.js` and `test-get-data-element.js`
- **Transport Management Tools**:
  - `CreateTransport`: Create new ABAP transport requests with automatic task creation
  - `GetTransport`: Retrieve comprehensive transport information with objects and tasks
  - Eclipse-compatible XML structure with proper Content-Type headers
  - Support for workbench (K) and customizing (T) transport types
  - Complete transport metadata parsing and validation
  - Full test coverage with `test-create-transport.js` and `test-get-transport.js`
- **Dictionary Objects Management Tools**:
  - `CreateTable`: Create new ABAP tables with fields, keys, and technical settings
  - `CreateStructure`: Create new ABAP structures with fields and type references
  - `GetView`: Retrieve ABAP database view definition including tables, fields, joins, and selection conditions
  - Comprehensive field definitions with data types, lengths, decimals, key flags, NOT NULL constraints
  - Support for domain and data element references in field definitions
  - Table delivery classes (A/C/L/G) and data categories (APPL0/APPL1/APPL2) configuration
  - Structure includes and field type references (domains, data elements, structures, tables)
  - View analysis with tables, joins, selection conditions, and optional data retrieval
  - Full test coverage with `test-create-table.js`, `test-create-structure.js`, and `test-get-view.js`
- Domain creation creates and activates domain in one operation (3 steps vs Eclipse's 7 steps)
- Data element creation follows same simplified approach (3 steps vs Eclipse's multiple LOCK/UNLOCK operations)
- All domain properties (datatype, length, decimals, lowercase, sign, conversion exit, value table) supported
- All data element properties (domain reference, field labels, type info, search help) supported

### Changed
- `CreateTable` handler now mirrors Eclipse ADT workflow: status check, `abapCheckRun`, lock cleanup, activation retry, and post-activation ident checks matching SAP behaviour.
- `BaseAbapConnection` merges session cookies across responses to keep SAP ADT sequences authenticated and clears them on reset.
- Added dedicated `jest.setup.js` to skip automatic MCP server bootstrap during Jest runs, eliminating TDZ errors in the test environment.
- Narrowed Jest `testMatch` patterns to `*.test.[tj]s` and removed legacy CLI scripts from the suite to prevent false negatives.
- Updated `tests/integration/handleGetFunction.int.test.js` to accept either JSON or plain-text payloads and perform case-insensitive source assertions.
- Translated legacy inline comments and documentation references to English for consistency with project guidelines.
- MCP protocol compliance: All handler responses now strictly follow the MCP protocol.
- Removed all `mimeType` and `data` fields from handler responses.
- For type `"text"` in `content`, only the `text` field is used.
- For type `"json"` in `content`, only the `json` field is used.
- Unified response format for all handlers: `{ isError, content: [{ type: "text", text: ... }] }` or `{ isError, content: [{ type: "json", json: ... }] }`.
- Fixed all MCP client errors related to invalid response format.
- Updated documentation and handler tables to reflect new response format.
- Added two new tools for batch ABAP object type detection:
  - DetectObjectTypeListArray: accepts array of objects via 'objects' parameter.
  - DetectObjectTypeListJson: accepts JSON payload with 'objects' array via 'payload' parameter.
- Added documentation for both tools: see [DetectObjectTypeListTools.md](docs/development/DetectObjectTypeListTools.md).
- Repository URL changed from `mario-andreschak/mcp-abap-adt` to `fr0ster/mcp-abap-adt`
- Added acknowledgment to original project in README.md
- **All Create handlers updated**:
  - `CreateDomain`, `CreateDataElement`, `CreateClass`, `CreateProgram`, `CreateInterface`
  - `CreateFunctionGroup`, `CreateTable`, `CreateStructure`, `CreateView`
  - All now validate transport_request based on package type ($TMP vs transportable)
  - `transport_request` parameter removed from `required` fields in tool schemas where applicable

### Removed
- **Deprecated Documentation Files**:
  - Removed `INSTALLATION_GUIDE_EN.md`, `INSTALLATION_GUIDE_UA.md`, `INSTALLATION_GUIDE_BY.md` (replaced by platform-specific guides)
  - Removed Smithery automatic installation instructions (not supported)
  - Removed Smithery badge from README.md
  - Removed all references to `@mario-andreschak/mcp-abap-adt` package

### Added
- New MCP tool: `DetectObjectTypeList`
  - Batch detection of ABAP object types by a list of names.
  - Input: `{ global: [{ name: string, type?: string }] }`
  - Output: `{ isError: boolean, content: Array<{ name, detectedType, description, shortText, longText, text, package, uri }> }`
  - Available via MCP API and web interface.
  - All comments and documentation in English.

### Changed
- All handler modules now use a unified in-memory caching mechanism via `objectsListCache`. This provides consistent, easily swappable cache logic across the codebase.
- The `filePath` parameter and all file write logic have been removed from all handlers. Handler results are now only cached in memory, not written to disk.
- This refactor improves maintainability, testability, and performance by eliminating redundant file operations and centralizing cache management.

## [1.4.0] - 2025-07-08

### Added
- All MCP handler functions now support an optional `filePath` parameter. If provided, the handler will save the result to the specified file path (any absolute or relative path, with any extension).
- All CLI test scripts now accept the `--filePath=...` argument to save the result to a file.
- The result written to file is exactly what is returned to the user (no extra formatting or caching).
- Improved error logging and debug output for file writing operations.
- Updated documentation and usage examples in README.md to reflect new file output support.
- Implemented utility `writeResultToFile` for safe file writing with directory restriction and logging.

## [1.3.0] - 2025-07-08

### Added
- Added integration test `tests/integration/handleGetFunction.int.test.js` for handleGetFunction.
- Significantly expanded integration test coverage in `src/index.test.ts` for all main tools (GetProgram, GetClass, GetFunctionGroup, GetFunction, GetTable, GetStructure, GetTableContents, GetPackage, GetInclude, GetTypeInfo, GetInterface, GetTransaction, GetEnhancements, GetSqlQuery, SearchObject).
- Added new checks for advanced scenarios (e.g., SQL generation, error handling, enhancement XML parsing).

### Changed
- Updated documentation regarding testing and integration scenarios.

## [1.2.0] - 2025-07-02

### Changed
- `GetWhereUsed` now supports any ADT object type (e.g. table/TABL, bdef/BDEF, etc.), not just class, program, include, function, interface, package.
- Updated documentation in README.md and jsdoc for supported object types and usage examples.

## [1.1.0] - 2025-02-19

### Added
- New `GetTransaction` tool to retrieve ABAP transaction details.
  - Allows fetching transaction details using the ADT endpoint `/sap/bc/adt/repository/informationsystem/objectproperties/values`.
  - Added documentation in README.md.

## [0.1.2] - 2025-02-18

### Changed
- Added Jest Test Script `index.test.ts` available through `npm test`
- Enhanced `makeAdtRequest` method to support:
  - Custom headers through an optional parameter
  - Query parameters through an optional `params` parameter
- Improved `handleGetPackage` method to use ADT's nodeContent API
  - Now uses POST request with proper XML payload
  - Added specific content type headers for nodeContent endpoint
  - Added filtering to return only objects with URI 
- Improved CSRF token handling in utils.ts
  - Added automatic CSRF token fetching for POST/PUT requests
  - Enhanced token extraction to work with error responses
  - Added cookie management for better session handling
  - Implemented singleton axios instance for consistent state
  - Added proper cleanup for test environments

## [0.1.1] - 2025-02-13

### Added
- New `GetInterface` tool to retrieve ABAP interface source code
  - Allows fetching source code of ABAP interfaces using the ADT endpoint `/sap/bc/adt/oo/interfaces/`
  - Similar functionality to GetClass but for interfaces
  - Added documentation in README.md

## [0.1.0] - Initial Release

### Added
- Initial release of the MCP ABAP ADT server
- Basic ABAP object retrieval functionality
- Support for programs, classes, function modules, and more
- Documentation and setup instructions

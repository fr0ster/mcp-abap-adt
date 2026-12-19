# Three profiles from use cases, and own profiles, use cases and guides — design

For 26.6.0, in the `feat/guides-library` PR. Owner's direction, 2026-12-19 (chat). Supersedes decision 2 (the twelve
pages) of `2026-12-17-profiles-v2-design.md`.

## Why

The twelve task profiles were made from guide pages, not from work. A report change found no object search; a dump found
no where-used. Laying the server's whole tool set over a developer's work gave 43 use cases in three groups and
a fourth group, workarounds. The three groups are the profiles: the standard ships the minimum, and who needs another cut writes
their own.

## Goal

A developer says what they do: understand, develop, or find a fault. One profile carries that work to its end. Work
that passes from one group to another costs one switch. A team can keep its own profiles and guides where it keeps its
scripts.

Not goals: new SAP tools; changes to `tiny`, `full`, `--set`, the restrictions or what scripts may call; a profile for
workarounds.

## 1. The profiles

`analysis`, `development` and `support`, beside `tiny` (default) and `full`. The twelve names of the branch go; none
was released; help, messages, guides and documents change with them, and the library's script group `analytics` becomes
`analysis`.

Under `--set ro` `development` starts and is offered without its writing tools: it still runs code, tests, ATC and the
debugger. This replaces the rule of `2026-12-19-set-and-profile-design.md` that a writing task stops a `ro` start.
`analysis` and `support` keep only reading and running tools under `rw` too.

| Profile | Core: tools / kB | Compact: tools / kB |
|---|---|---|
| `analysis` | 51 / 79 | 8 / 34 |
| `development` | 123 / 200 | 25 / 86 |
| `support` | 48 / 78 | 17 / 44 |
| `full`, for comparison | 322 / 467 | 54 / 178 |

Measured on the built servers, one server tool of each count included; the script, guide and resource tools add up to
37 kB. The lists are in the appendix.

The debugger is in `development` and in `support` (owner): code just written and misbehaving is debugged where it is
corrected. Changing a variable and ending the debugged program stay in `support`.

## 2. The use cases

- **analysis (14):** explain unfamiliar code; assess the impact of a change; write a specification; review a change
  before activation; find a business rule; find the enhancements and BAdIs of a process; trace a field; find a reusable
  API; check a transport's contents; what changed between versions; explain a RAP application or OData service; overview
  of a package; which authorizations the code checks; check data against an assumption.
- **development (19):** create a report; change a report; ALV report; create a class or interface; change a class;
  function module; dictionary objects; CDS view; RAP application, with AMDP when needed; OData UI service; OData Web
  API; change the class of an existing BAdI implementation; write and run tests; fix ATC findings; prepare a transport;
  restore an earlier version; fix activation errors; delete objects (script); abapGit (script).
- **support (10):** cause of a dump; wrong result; slow program; debug an execution; profile an execution; failing OData
  or RAP request; where an error message comes from; missing authorization; debug an AMDP method (script); memory growth
  (script).
- **workaround:** what ADT does not offer, done by a script or a driver class; releasing a lock is one. Its own design
  comes later; the present workaround page and its library scripts stay.

Each use case has a guide page under its group, `guide/usecase/<group>/<use case>`, with the steps for core and for
compact. Each group has an index page, one line per use case: the start instructions and the answer of `UseProfile`
point to it.
The texts of the twelve pages are reused. A page says what usually follows and whether that needs a switch: a dump leads
to debugging, a slow program to a trace and back, a RAP application to an AMDP. A prompt of today moves to its use case;
no new prompts. Texts stay generated at build time and selected at run time.

**How the model meets them.** Started with a profile, the instructions name its index page. After a switch the answer of
`UseProfile` lists the profile's use cases, title and URI, so the model goes on without a search. The user chose the
profile, so it leads: `FindGuide` answers the use cases of the profile in use first and those of other profiles apart,
each with its profile. A use case read under a profile it does not belong to opens with
one line: the profile it is done under, and `UseProfile` where it is served. Today such a page only words its steps as
script calls and names no profile.

**A wrong choice** costs a detour, not the work: a use case closes no tool, every step's tool is in the profile. To make
it rare, the line of a use case in the index says when to take it and, where another is near (slow program and profile
an execution, wrong result and debug an execution), when to take that one instead. The index asks the model to name the
use case it took in one line before it starts, so the user can correct it, and to ask when two fit. A prompt of a use
case is the user's own choice and leaves none to the model.

**A profile is the union of the tools its pages' steps name.** A step marked for a script names its tools without
granting them. The appendix is what that union must give; a difference is reviewed, never silently accepted.

## 3. What the tools cannot do

The pages say this where the work meets it:

- no tool names the class that implements a BAdI, or changes that assignment;
- no tool reads a recorded failed authorization check;
- compact has no detail of a Gateway error and no reading of memory snapshots;
- compact writes domains, data elements and table types as a whole metadata document, and creates no function group
  include;
- test includes of reports and function groups, and test classes of CDS views, are created by a script on core;
  compact has no tool that creates them.

New tools come after the release.

## 4. Own profiles and guides

Today an own profile lives in the YAML `profiles` key. It stays, for who configures the launch.

**They are kept as scripts are: in the resource store** (owner). The store is an interface: ours keeps session
resources in memory and global ones in `MCP_RESOURCE_DIR`; an embedder may give one over a database.

- **Two kinds, `guide` and `profile`,** beside `transfer`, `script` and `checkpoint`, written by `WriteResource` with
  the same scopes as a script. No new tool. On disk: `guides/` and `profiles/` beside `scripts/`.
- **A guide** is Markdown text. Its `description` is its line in `FindGuide`, which finds it beside the shipped pages;
  `ReadGuide` reads it, so its `uri` is a string, no longer a fixed list. With guides off, `ReadResource` reads it.
- **A profile** is a YAML document: `name`, `purpose`, `tools` (`core` or `compact`), `allow-actions`, optional
  `guide` (a URI). It has no `deny-actions`: a profile is the list of what it shows, and what is forbidden stands in the
  restrictions. `tools` is needed because one store may serve both families, whose tool
  names differ; a server offers only the profiles of its own.
- **An own use case** (owner) is information: it ties a task to the profiles it is done under and to its guidance. It
  grants nothing; tools come from the profile alone. It is a guide whose text opens with a YAML header between `---`
  lines: `title` and `profiles` (one or more names, shipped or own, not `tiny` or `full`). It stands in the index of
  each of those profiles beside the shipped use cases, marked as the user's, and `FindGuide` names its profiles. A task
  that needs a tool its profile lacks needs an own profile. A guide without a header is a page of its own. A shipped page cannot be
  replaced: a title the index already has is refused.
- **The guide of a global profile** is a shipped or a global one: a session's guide ends with its session.
- **Names.** A shipped name, a name of the YAML key, or one already stored in reach is refused. A session's own profile
  wins over a global one of the same name written later by somebody else.
- **The bound.** A profile shows less, never more: the set and the restrictions decide what may be called.
- **Use.** `UseProfile` reads the store at the call, so its `name` is a string, no longer a fixed list, and a saved
  profile is usable at once; an unknown name is answered with the names there are. Naming the profile in use applies it
  again when its text changed. `choose-profile` lists the stored ones too; over Streamable HTTP, where a prompt carries
  no long session, the global ones only. `--profile` takes a global one.
- **YAML profiles** gain `purpose` and `guide` with the same meaning.
- **An embedder's store** written before 26.6.0 keeps working for the old kinds; what it refuses is answered as
  refused. The check of stored profiles is one library function over what the store lists without a session; our
  launchers call it, an embedder may.
- **A read-only `MCP_RESOURCE_DIR`** that starts today still starts: the two new directories are made at the first write.

**Faults.** They are the same for a profile and a use case. A fault is: a tool or selector value this family does not have (either set, either transport, data tools on),
no `allow-actions` in a profile, a taken name or title, an unknown key, a profile that does not exist, a guide that
cannot be read. A tool only this launch does not serve is
no fault.

- **At the write** a faulty profile is refused, and the answer names every fault.
- **The shipped profiles** are checked at build: a tool a page names that its family does not have fails the build.
- **At the start** every user's profile and use case is checked, selected or not (owner: a later switch to a faulty one would cost the
  session): the YAML ones and every global stored one of this family. Any fault stops the start, all faults in one
  message, each with the place of its profile (the YAML key, or the URI and, in our store, the file), so it can be
  corrected while the server is down. A store that cannot be read stops the start too: its profiles cannot be checked.
- **At a switch** a profile that became faulty after the start is refused with its faults, and the profile in use stays.
- **The restriction lists** (`--allow-actions`, `--deny-actions`, `--script-only-actions`, as flag, variable or YAML)
  follow the same rule: a name nothing in the family has stops the start (owner). They are released, so the CHANGELOG
  and the migration notes say what to correct.

Discarding a guide that a stored profile names, or a profile that a stored use case names, is refused, and the
answer names what holds it.

## Approaches considered

- **Profile files named in the YAML** (a path per guide): a second storage beside the one scripts have. Rejected by the
  owner.
- **A tool of its own for saving a profile:** one more description in every list, for what `WriteResource` does.
- **Many small profiles (one per use case):** the smallest lists, but a switch at every turn of real work.

## Proof

1. Offline: every call of every page's walk is served under its profile and fits the tool's schema, core and compact.
2. Own profiles, use cases and guides: write, list, use, discard, each fault at write and at start; stdio and Streamable HTTP; our
   store and a test store standing for an embedder's.
3. The choice: fresh models get a task in a user's words and the index of the profile alone, and name the use case. Each
   use case is asked in several wordings, the near pairs on purpose. A line that misleads is rewritten and asked again.
4. Live, on premise, without a model: one walk per use case that can be reproduced there; writing walks create and
   remove their own objects. The cloud cases are not run before January 2027, and the PR says so.
5. With a model: the 24 runs on hold, after the owner's word.

## Left to the builder

Page texts; how pages share steps; how the store finds a stored profile by name, provided an embedder's present store
still compiles and works.

## Appendix: the tools

### `analysis`

**Core (50).** `CheckBehaviorDefinition`, `CheckClass`, `CheckDdl`, `CheckProgram`, `GetATCResult`, `GetBehaviorDefinition`, `GetClass`, `GetDataElement`, `GetDdicFields`, `GetDdl`, `GetDomain`, `GetEnhancementImpl`, `GetEnhancementSpot`, `GetEnhancements`, `GetFunctionGroup`, `GetFunctionInclude`, `GetFunctionModule`, `GetInclude`, `GetIncludesList`, `GetInterface`, `GetLocalDefinitions`, `GetLocalTestClass`, `GetLocalTypes`, `GetMessageClass`, `GetMetadataExtension`, `GetObjectDraft`, `GetObjectOutline`, `GetObjectVersionDiff`, `GetObjectVersionSource`, `GetObjectVersions`, `GetPackageTree`, `GetProgram`, `GetServiceBinding`, `GetServiceBindingPreviewUrl`, `GetServiceDefinition`, `GetSourcePart`, `GetSqlQuery`, `GetStructure`, `GetTable`, `GetTableType`, `GetTextElements`, `GetTransaction`, `GetTransport`, `GetWhereUsed`, `ListATCResults`, `ListTransports`, `ReadTransportActionLog`, `ReadTransportObjects`, `SearchObject`, `SearchSource`.

**Compact.** `HandlerCheckRun`: BEHAVIOR_DEFINITION, CLASS, DDL, PROGRAM; `HandlerGet`: BEHAVIOR_DEFINITION, CLASS, DATA_ELEMENT, DDL, DOMAIN, ENHANCEMENT_IMPLEMENTATION, ENHANCEMENT_SPOT, FUNCTION_GROUP, FUNCTION_MODULE, INCLUDE, INTERFACE, LOCAL_DEFINITIONS, LOCAL_TEST_CLASS, LOCAL_TYPES, MESSAGE_CLASS, METADATA_EXTENSION, PROGRAM, PROGRAM_TEXT_ELEMENTS, SERVICE_BINDING, SERVICE_DEFINITION, STRUCTURE, TABLE, TABLE_TYPE, TRANSPORT; `HandlerGetData`; `HandlerGetPartial`: CLASS, FUNCTION_GROUP, FUNCTION_MODULE, PROGRAM; `HandlerRepository`: include_tree, transaction; `HandlerSystem`: atc_result, atc_results, package_tree, search_object, search_source, transports, where_used; `HandlerVersionHistory`: behavior_definition, class, ddl, enhancement, function_module, include, interface, program, structure, table.

### `development`

**Core (122).** `ActivateObjects`, `AddTransportObject`, `CheckBehaviorDefinition`, `CheckClass`, `CheckDdl`, `CheckFunctionModule`, `CheckInterface`, `CheckProgram`, `CheckStructure`, `CheckTable`, `CreateBehaviorDefinition`, `CreateBehaviorImplementation`, `CreateClass`, `CreateDataElement`, `CreateDdl`, `CreateDomain`, `CreateFunctionGroup`, `CreateFunctionInclude`, `CreateFunctionModule`, `CreateInclude`, `CreateInterface`, `CreateMessageClass`, `CreateMetadataExtension`, `CreateProgram`, `CreateServiceBinding`, `CreateServiceDefinition`, `CreateStructure`, `CreateTable`, `CreateTableType`, `CreateTransport`, `CreateTransportTask`, `DebugGetStack`, `DebugGetVariables`, `DebugSetBreakpoints`, `DebugSetStackPosition`, `DebugStartListener`, `DebugStep`, `DebugStop`, `DebugWait`, `GetATCFindings`, `GetATCResult`, `GetATCRunStatus`, `GetBehaviorDefinition`, `GetBehaviorImplementation`, `GetClass`, `GetDataElement`, `GetDdicFields`, `GetDdl`, `GetDomain`, `GetEnhancementSpot`, `GetFunctionGroup`, `GetFunctionInclude`, `GetFunctionModule`, `GetInactiveObjects`, `GetInclude`, `GetIncludesList`, `GetInterface`, `GetLocalDefinitions`, `GetLocalTestClass`, `GetLocalTypes`, `GetMessageClass`, `GetMessageClassMessage`, `GetMetadataExtension`, `GetObjectDraft`, `GetObjectOutline`, `GetObjectVersionDiff`, `GetObjectVersionSource`, `GetObjectVersions`, `GetPackage`, `GetProgram`, `GetServiceBinding`, `GetServiceBindingPreviewUrl`, `GetServiceDefinition`, `GetSourcePart`, `GetSqlQuery`, `GetStructure`, `GetTable`, `GetTableSettings`, `GetTableType`, `GetTextElements`, `GetTransport`, `GetUnitTestResult`, `GetWhereUsed`, `ListATCResults`, `ListServiceBindingTypes`, `ListTransports`, `MoveTransportObjects`, `ReadTransportActionLog`, `ReadTransportObjects`, `RemoveTransportObject`, `RunATC`, `RunAbapUnit`, `RuntimeGetDumpById`, `RuntimeListFeeds`, `RuntimeRunClass`, `RuntimeRunProgram`, `SearchObject`, `SearchSource`, `UpdateBehaviorDefinition`, `UpdateBehaviorImplementation`, `UpdateClass`, `UpdateDataElement`, `UpdateDdl`, `UpdateDomain`, `UpdateFunctionInclude`, `UpdateFunctionModule`, `UpdateInclude`, `UpdateInterface`, `UpdateLocalDefinitions`, `UpdateLocalTestClass`, `UpdateLocalTypes`, `UpdateMessageClassMessage`, `UpdateMetadataExtension`, `UpdateProgram`, `UpdateServiceBinding`, `UpdateServiceDefinition`, `UpdateSourcePart`, `UpdateStructure`, `UpdateTable`, `UpdateTableSettings`, `UpdateTableType`, `UpdateTextElements`.

**Compact.** `HandlerActivate`: BEHAVIOR_DEFINITION, CLASS, CLASS_TEXT_ELEMENTS, DATA_ELEMENT, DDL, DOMAIN, FUNCTION_GROUP, FUNCTION_GROUP_TEXT_ELEMENTS, FUNCTION_MODULE, INCLUDE, INTERFACE, METADATA_EXTENSION, PROGRAM, PROGRAM_TEXT_ELEMENTS, SERVICE_BINDING, SERVICE_DEFINITION, STRUCTURE, TABLE, TABLE_TYPE; `HandlerCheckRun`: BEHAVIOR_DEFINITION, CLASS, DATA_ELEMENT, DDL, DOMAIN, FUNCTION_MODULE, INTERFACE, PROGRAM, STRUCTURE, TABLE, TABLE_TYPE; `HandlerCreate`: BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, CLASS, DATA_ELEMENT, DDL, DOMAIN, FUNCTION_GROUP, FUNCTION_MODULE, INCLUDE, INTERFACE, MESSAGE_CLASS, METADATA_EXTENSION, PROGRAM, SERVICE_BINDING, SERVICE_DEFINITION, STRUCTURE, TABLE, TABLE_TYPE; `HandlerDebugBreakpoints`: deleteBreakpoint, setBreakpoints; `HandlerDebugMaintain`: getChildVariables, getStack, getVariables; `HandlerDebugSession`: attach, detachDebugger, end, listen, setDebuggerSettings, stopListener; `HandlerDebugStep`: setStackPosition, stepContinue, stepInto, stepOver, stepReturn; `HandlerDumpList`; `HandlerDumpView`; `HandlerGet`: BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, CLASS, CLASS_TEXT_ELEMENTS, DATA_ELEMENT, DDL, DOMAIN, ENHANCEMENT_SPOT, FUNCTION_GROUP, FUNCTION_GROUP_TEXT_ELEMENTS, FUNCTION_MODULE, INCLUDE, INTERFACE, LOCAL_DEFINITIONS, LOCAL_TEST_CLASS, LOCAL_TYPES, MESSAGE_CLASS, MESSAGE_CLASS_MESSAGE, METADATA_EXTENSION, PACKAGE, PROGRAM, PROGRAM_TEXT_ELEMENTS, SERVICE_BINDING, SERVICE_DEFINITION, STRUCTURE, TABLE, TABLE_SETTINGS, TABLE_TYPE, TRANSPORT; `HandlerGetData`; `HandlerGetPartial`: CLASS, FUNCTION_GROUP, FUNCTION_MODULE, INCLUDE, PROGRAM; `HandlerLock`: BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, CLASS, CLASS_TEXT_ELEMENTS, DATA_ELEMENT, DDL, DOMAIN, FUNCTION_GROUP_TEXT_ELEMENTS, FUNCTION_INCLUDE, FUNCTION_MODULE, INCLUDE, INTERFACE, METADATA_EXTENSION, PROGRAM, PROGRAM_TEXT_ELEMENTS, SERVICE_BINDING, SERVICE_DEFINITION, STRUCTURE, TABLE, TABLE_SETTINGS, TABLE_TYPE; `HandlerProfileRun`; `HandlerRepository`: inactive_objects, include_tree; `HandlerServiceBindingListTypes`; `HandlerSystem`: atc_findings, atc_result, atc_results, atc_run, atc_status, search_object, search_source, transports, where_used; `HandlerTransport`: add_object, create_request, create_task, move_objects, remove_object; `HandlerUnitTestResult`; `HandlerUnitTestRun`; `HandlerUnitTestStatus`; `HandlerUpdate`: BEHAVIOR_DEFINITION, BEHAVIOR_IMPLEMENTATION, CLASS, CLASS_TEXT_ELEMENTS, DATA_ELEMENT, DDL, DOMAIN, FUNCTION_GROUP_TEXT_ELEMENTS, FUNCTION_MODULE, INCLUDE, INTERFACE, LOCAL_DEFINITIONS, LOCAL_TEST_CLASS, LOCAL_TYPES, MESSAGE_CLASS_MESSAGE, METADATA_EXTENSION, PROGRAM, PROGRAM_TEXT_ELEMENTS, SERVICE_BINDING, SERVICE_DEFINITION, STRUCTURE, TABLE, TABLE_SETTINGS, TABLE_TYPE; `HandlerUpdatePartial`: CLASS, FUNCTION_GROUP, INCLUDE, PROGRAM; `HandlerVersionHistory`: behavior_definition, class, ddl, function_module, interface, program, structure, table.

### `support`

**Core (47).** `DebugCreateWatchpoint`, `DebugDeleteBreakpoint`, `DebugDeleteWatchpoint`, `DebugGetStack`, `DebugGetVariables`, `DebugListWatchpoints`, `DebugSetBreakpoints`, `DebugSetStackPosition`, `DebugSetVariable`, `DebugStartListener`, `DebugStep`, `DebugStop`, `DebugTerminate`, `DebugWait`, `GetBehaviorDefinition`, `GetClass`, `GetDdicFields`, `GetDdl`, `GetEnhancements`, `GetFunctionInclude`, `GetFunctionModule`, `GetInclude`, `GetLocalTypes`, `GetMessageClassMessage`, `GetObjectOutline`, `GetObjectVersionDiff`, `GetObjectVersionSource`, `GetObjectVersions`, `GetProgram`, `GetServiceBinding`, `GetServiceBindingPreviewUrl`, `GetServiceDefinition`, `GetSourcePart`, `GetSqlQuery`, `GetTransaction`, `GetWhereUsed`, `ReadTransportObjects`, `RuntimeAnalyzeProfilerTrace`, `RuntimeGetDumpById`, `RuntimeGetGatewayErrorLog`, `RuntimeGetProfilerTraceData`, `RuntimeListFeeds`, `RuntimeListProfilerTraceFiles`, `RuntimeRunClass`, `RuntimeRunProgram`, `SearchObject`, `SearchSource`.

**Compact.** `HandlerDebugBreakpoints`: createWatchpoint, deleteBreakpoint, deleteWatchpoint, listWatchpoints, setBreakpoints; `HandlerDebugMaintain`: getChildVariables, getStack, getVariables, setVariableValue; `HandlerDebugSession`: attach, detachDebugger, end, listen, setDebuggerSettings, stopListener, terminateDebuggee; `HandlerDebugStep`: setStackPosition, stepContinue, stepInto, stepOver, stepReturn; `HandlerDumpList`; `HandlerDumpView`; `HandlerGet`: BEHAVIOR_DEFINITION, CLASS, DDL, INCLUDE, LOCAL_TYPES, MESSAGE_CLASS_MESSAGE, PROGRAM, SERVICE_BINDING, SERVICE_DEFINITION, TABLE, TRANSPORT; `HandlerGetData`; `HandlerGetPartial`: FUNCTION_MODULE; `HandlerProfileList`; `HandlerProfileRun`; `HandlerProfileSchedule`; `HandlerProfileView`; `HandlerRepository`: transaction; `HandlerSystem`: search_object, search_source, where_used; `HandlerVersionHistory`: behavior_definition, class, ddl, function_module, include, program.

# Three profiles generated from use cases, and own profiles, guides and prompts — design

For 26.6.0, in the `feat/guides-library` PR. Owner's direction, 2026-12-19 (chat). Supersedes decision 2 (the twelve
pages) of `2026-12-17-profiles-v2-design.md`.

## Why

The twelve task profiles were made from guide pages, not from work. A report change found no object search; a dump found
no where-used. Laying the server's whole tool set over a developer's work gave 43 use cases in three groups and
a fourth group, workarounds. The three groups are the profiles: the standard ships the minimum, and who needs another cut writes
their own.

## Goal

A developer says what they do: understand, develop, or find a fault. One profile carries that work to its end. Work
that passes from one group to another costs one switch. A team can keep its own profiles, guides and prompts where it
keeps its scripts.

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

The owner's model: **a use case describes a goal or a class of goals; a profile is the set of tools; a guide is hints.**
Different use cases are solved within one profile: they differ in how the tools are used, not in which profile is on.
The profile is generated from its use cases. The use case itself is our source, used in development only. **The profile is
all that is stated** (owner): with its tools, and the guides a prompt names, the model decides how to reach the goal. Neither
a use case nor a guide is something to choose.

- **analysis (10):** explain a development, whatever it is: a report, a transaction, a class, a function module, a BAdI with its
  implementations, an enhancement (a source code plug-in, a class enhancement), a CDS view, a RAP application or an OData
  service; write a specification; examine a change, made, saved or only
  planned, of an object, between two versions or since a date, or of a whole transport: why it was made, what it differs in,
  whether it is sound, what it has affected or will affect (owner: one class of goals; a planned change is checked too, as a
  source not stored); find a business rule; find the enhancements and BAdIs of a process;
  trace a field; find a reusable API; overview
  of a package; which authorizations the code checks; check data against an assumption.
  A use case is a goal; a single check on the way to one is not (owner: reading a transport's contents or comparing versions belongs to the review; debugging and
  tracing are means, and one means serves several goals).
- **development (9)** (owner: a use case is a class of tasks, so kinds of object, and creating and changing, are variants of one):
  write or change code: a report, ALV included, a class or interface, a function module, the class of an existing BAdI
  implementation; build or change a data model: dictionary objects, CDS views; build or change a RAP application or an OData
  service, UI or Web API, with AMDP when needed; write and run tests; correct what a check reports: ATC findings, activation
  errors; prepare a transport; restore an earlier version; delete objects (script); abapGit (script).
- **support (5):** analyse a dump, with the debugger where the dump does not show the cause; analyse an execution (owner: these
  are two cases): a wrong result, how a value came to be, slowness, growing memory, an AMDP method, by debugging, or by tracing
  where a debugger cannot be used or time is the question (memory and AMDP by script); failing OData or RAP request; where an
  error message comes from; missing authorization.
- **workaround:** what ADT does not offer, done by a script or a driver class; releasing a lock is one. Its own design
  comes later; the present workaround page and its library scripts stay.

- **tiny (4)** (owner: writing these is a use case too, and its profile is the one with the resource tools): write a script; write
  a prompt; write a guide; write a profile. Each covers a new one and a change of a stored one. A user's own use case is a goal
  with its parameters, profile and guides, which is what a prompt holds: it is stored as one. `tiny` keeps its list (scripts,
  guides, resources); the build checks that it holds every tool the four call. A prompt of theirs names `tiny`; every shipped
  profile holds these tools beside its own, so the switch is asked for only where the profile in use lacks one, as a user's own
  may, and the four are listed under every profile. Such a prompt states the format it asks for (the keys, an example), from the
  same source as the refusal of a faulty one, so the model needs no guide for it; a script's keeps to the scripts guide, which
  stays. **The model knows where and how to save** (owner), with a prompt or without one: each of the four names the call that
  writes it, and the tools' own texts say where it is kept on this server (for the session, or for every session where a
  directory is configured), that saving gives a URI and never overwrites, and that a change is a new copy and the discard of the
  old one. `WriteScript` takes the same `scope` as `WriteResource`; today it has none and does not say where the script goes. **Each server writes for itself** (owner):
  core and compact have the four in their own words, with examples of their own tools; what is written there carries that
  server's `tools`, and names the profile in use unless the user's goal needs another. Under `tiny` that is a prompt for `tiny`:
  a goal reached by scripts.

**One description each, as data:** its name, its group, the goal in a user's words with the variants it covers (create and
change, one object or a package), the parameters its prompt takes (the object, the package, the request, …), and the calls that reach it on core and on compact, each with example arguments. A
call made by a script is marked so. Nothing else lists a profile's tools.
**The prompt says what the action is for** (owner): a use case that covers a class of goals (examine a change, analyse an
execution, analyse a dump, explain a development) takes a parameter `purpose`, the reason in the user's words ("why was it
made", "who is affected", "this total is wrong", "it is slow"), which stands in `<goal>` and decides what the model looks for.
It is required where the goal means nothing without it (an execution); elsewhere, not given, the whole task is answered.

**Clusters** (owner) help to form the profiles and to check them. A cluster is a small set of tools that are of no use apart:
lock, write, unlock, check and activate one kind of object; set, list and delete a watchpoint; start an ATC run, ask for
its state, read its findings. Core and compact have their own, as data beside the use cases.

- **Forming.** A use case's call brings its cluster whole, so an author need not remember the unlock. A tool in no cluster comes
  alone.
- **Checking.** The build fails where a profile holds a part of a cluster, under every set; what `ro` leaves out is left out as a
  cluster's writing part, so a lock never stays without its write. A member no use case calls is listed for review:
  either a use case is missing or the cluster is too wide.
- **Size.** Clusters stay small: reading a class and changing it are two, the debugger's reading and its interfering
  (changing a variable, ending the program) are two, so `development` may have the one without the other.

**Generated from them at build,** for each family and set:

- the profiles: the calls of the group's use cases with their clusters, the script's calls left out. Under `ro` the writing
  ones drop out. The appendix is what the union must give; a difference is reviewed, never silently accepted;
- `FindTool`'s search by task, from the use cases' words;
- the offline check of every walk, and the calls of the live one (see Proof).

A call to a tool its family does not have fails the build.

**What the model gets** is the profile's tools, whose descriptions and schemas must be enough.

**A guide is a skill** (owner), in the format of the Agent Skills specification (agentskills.io): a `SKILL.md` whose
frontmatter holds `name` and `description` (what it does and when to use it), then the hints. It is added where it is needed,
and a prompt names it.

**Guides** (owner). Ideally none is needed. 26.6.0 ships no guide of a use case: the twelve pages go, with the group indexes
made of them. A patch corrects a recorded
misuse where its fault lies: the tool, its schema, its description, its refusal, or a guide. A guide comes out when a
problem is found that a change of the code cannot close, and names its record. What serves them stays: `FindGuide`, `ReadGuide` and own guides (section 4). The pages that describe the tools by object
class, the workarounds and the scripts guide stay: under `tiny` they are how the model learns the tools scripts call.

**A prompt ties them together** (owner): a goal, the profile to reach it with and, where needed, guides. The server has its own,
users add theirs (section 4).

- **Ours** are generated at build from the use cases, one each: the use case's goal with its parameters, its profile, a guide where
  one is needed. They
  take the place of the twelve pages' tools prompts; the prompts that run a library script stay. A prompt is the user's to pick;
  the model is not shown the list.
- **The text is structured with XML tags**, one per section, as Anthropic's prompting guide recommends (owner), ours and the users' alike: `<goal>`, the
  values given in `<arguments>`, `<profile>` and, where needed, `<guides>`. Around them it asks the model to switch with
  `UseProfile` where another profile is in use and to
  read the guides named. Getting a prompt changes nothing on the server. Where `UseProfile` is not served, only the prompts of the profile in use
  are listed.

The start instructions and the answer of `UseProfile` name the profile and its purpose. A sentence of the twelve pages that says what
no description says is listed for review: it belongs to the tool or is dropped.

## 3. What the tools cannot do

Said in the documents, and in the description or the refusal of the tool the work meets it at:

- no tool names the class that implements a BAdI, or changes that assignment;
- no tool reads a recorded failed authorization check;
- compact has no detail of a Gateway error and no reading of memory snapshots;
- compact writes domains, data elements and table types as a whole metadata document, and creates no function group
  include;
- test includes of reports and function groups, and test classes of CDS views, are created by a script on core;
  compact has no tool that creates them.

New tools come after the release.

## 4. Own profiles, guides and prompts

Today an own profile lives in the YAML `profiles` key. It stays, for who configures the launch.

**They are kept as scripts are: in the resource store** (owner). The store is an interface: ours keeps session
resources in memory and global ones in `MCP_RESOURCE_DIR`; an embedder may give one over a database.

- **Three kinds, `guide`, `profile` and `prompt`,** beside `transfer`, `script` and `checkpoint`, written by `WriteResource` with
  the same scopes as a script. No new tool. On disk: `guides/`, `profiles/` and `prompts/` beside `scripts/`.
- **A guide** is one `SKILL.md`. Its frontmatter is checked at the write by the specification's rules for `name` and
  `description`; other fields pass unchanged and grant nothing, `allowed-tools` included. Its `description` is its line in
  `FindGuide`, which finds it beside the shipped pages; `ReadGuide` reads it, so its `uri` is a string, no longer a
  fixed list. With guides off, `ReadResource` reads it. A skill's further files (`scripts/`, `references/`) are not kept in 26.6.0.
- **A profile** is a YAML document: `name`, `purpose`, `tools` (`core` or `compact`), `allow-actions`. It names no guide. It has no `deny-actions`: a profile is the list of what it shows, and what is forbidden stands in the
  restrictions. `tools` is needed because one store may serve both families, whose tool
  names differ; a server offers only the profiles of its own.
- **A prompt** is written in our own format, the simplest for us (owner): a frontmatter, read by the same code as a guide's, and
  below it the text.

  ```
  ---
  name: check-order-change
  description: What a change of an order class affects
  arguments:
    - name: object
      description: The class changed
      required: true
  profile: analysis
  guides: [mcp-abap://resource/…]
  ---
  Say who is affected by the change and what to test.
  ```

  Every key is optional, `tools` (`core` or `compact`) too. Only what the frontmatter states is checked: its keys and their form,
  that the profile and the guides exist, a free name. The text is the user's own: passed to the model as written, never judged, no
  warning. A model would be needed to judge a text; every check of ours is deterministic, at start and at the write alike (owner).
  The same holds for a guide's text. Getting the prompt gives the model the sections in XML tags, as ours (section 3), the text
  as `<goal>`; there is no template language.
  Without `tools` it is listed on both families, and a profile it names is a shipped one.
  With a `name` it is listed in `prompts/list` beside ours, and the server sends `prompts/list_changed` when one is stored or
  discarded. Text without a frontmatter, or without a name, is stored and read by its URI, not listed. Over Streamable HTTP,
  where a prompt request carries no long session, the global ones only. A global prompt names a shipped or a global profile and
  guide.
- **Names.** A shipped name, a name of the YAML key, or one already stored in reach is refused. A session's own profile
  wins over a global one of the same name written later by somebody else.
- **The bound.** A profile shows less, never more: the set and the restrictions decide what may be called.
- **Use.** `UseProfile` reads the store at the call, so its `name` is a string, no longer a fixed list, and a saved
  profile is usable at once; an unknown name is answered with the names there are. Naming the profile in use applies it
  again when its text changed. `choose-profile` lists the stored ones too; over Streamable HTTP, where a prompt carries
  no long session, the global ones only. `--profile` takes a global one.
- **YAML profiles** gain `purpose` with the same meaning.
- **An embedder's store** states the kinds it keeps in its scopes; the server offers those alone and refuses the others in
  words. Compatibility with the stores of 26.5 is not kept (owner): such a store takes the wider type. The check of stored profiles is one library function over what the store lists without a session; our
  launchers call it, an embedder may.
- **A read-only `MCP_RESOURCE_DIR`** that starts today still starts: the new directories are made at the first write.

**Faults.** A fault is: a tool or selector value this family does not have (either set, either transport, data tools on),
no `allow-actions` in a profile, a taken name, an unknown key; in a prompt only its frontmatter. A tool only this launch does not serve is
no fault.

- **At the write** a faulty profile or frontmatter of a guide or a prompt is refused, and the answer names every fault.
- **The shipped profiles** are checked at build: a tool a use case calls that its family does not have fails the build.
- **At the start** every user's profile is checked, selected or not (owner: a later switch to a faulty one would cost the
  session): the YAML ones and every global stored one of this family; the frontmatter of every
  global stored prompt of this family with them. Any fault stops the start, all faults in one
  message, each with the place of its profile (the YAML key, or the URI and, in our store, the file), so it can be
  corrected while the server is down. A store that cannot be read stops the start too: its profiles cannot be checked.
- **At a switch** a profile that became faulty after the start is refused with its faults, and the profile in use stays.
- **The restriction lists** (`--allow-actions`, `--deny-actions`, `--script-only-actions`, as flag, variable or YAML)
  follow the same rule: a name nothing in the family has stops the start (owner). They are released, so the CHANGELOG
  and the migration notes say what to correct.

## Approaches considered

- **Profile files named in the YAML** (a path per guide): a second storage beside the one scripts have. Rejected by the
  owner.
- **A tool of its own for saving a profile:** one more description in every list, for what `WriteResource` does.
- **A guide for every use case:** words without a recorded problem; what models did get wrong was mostly the tool's own form.
- **Choosing a guide** (a prompt or a start option beside the profile): one more choice; the prompt names the guide. Rejected by the
  owner.
- **Use cases the model must choose from:** no measured gain, and a wrong choice costs a detour.
- **The MCP extension for skills** (`io.modelcontextprotocol/skills`, beta): it hands skills to the client itself, and some clients
  support it. Later, with the first shipped guide; the format chosen now is the one it needs.
- **Many small profiles (one per use case):** the smallest lists, but a switch at every turn of real work.

## Proof

1. Offline: every call of every use case is served under its profile and fits the tool's schema, core and compact.
2. Own profiles, guides and prompts: write, list, use, discard, each fault at write and at start; stdio and Streamable HTTP; our
   store and a test store standing for an embedder's.
3. Live, on premise, without a model: one walk per use case that can be reproduced there; writing walks create and
   remove their own objects. The cloud cases are not run before January 2027, and the PR says so.
4. With a model: the 24 runs on hold, after the owner's word.

## Left to the builder

The form of the use-case and cluster data, where one cluster ends and the next begins; how the store finds a stored profile by name, provided an embedder's present store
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

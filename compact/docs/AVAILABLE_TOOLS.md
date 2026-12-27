# Compact Tools — MCP ABAP ADT

Generated from the built packages, not from source text: these are the tool
definitions a client receives.

- Tools: 31
- Read-only half: `@mcp-abap-adt/compact-readonly-entries`
- Modifying half: `@mcp-abap-adt/compact-modify`
- Debugger verbs: `@mcp-abap-adt/compact`, served under `--set ro` and `--set rw` alike
- `HandlerSession`: `@mcp-abap-adt/lib`, in every compact binary with its transport's actions: on stdio (`mcp-abap-adt-compact`) `leftover_list` and `leftover_logoff`, the leftover sessions, in both sets; on `-compact-http` `open` and `close`, the long session
- `HandlerScript`: `@mcp-abap-adt/lib`, in every compact binary: its `run`, `stop`, `get` and `list` run and follow script runs where the host gave an owner of them, and its `run_get`, `run_list` and `run_discard` read the long reads called with `background: true` (without it a long read answers its result in the call), and a `HandlerProfile` `run` called with `background: true`
- Batch mode: `HandlerBatch` of `@mcp-abap-adt/lib`, in every compact binary, on every transport. Every other tool's description, as the server lists it, ends with one sentence saying how a call of it behaves in batch mode: recordable, recordable for the arguments it names, or run outside batch mode; the descriptions on this page are the tools' own, without it ([Batch Mode](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/BATCH_MODE.md))
- Command: `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with `--set rw` serves every tool under Tools; with `--set ro` (the default) those that change no development object: the read-only half, the runs (`HandlerUnitTestRun`, `HandlerProfile` `schedule` and `run`), the debugger, `HandlerBatch`, `HandlerScript` and `HandlerSession` (its `leftover_list` and `leftover_logoff`). The profile `full` shows the model all of them, `tiny` (the default) its scripts. `mcp-abap-adt-compact-http` serves the same without the leftover-session actions, with what [Streamable HTTP Binaries](#streamable-http-binaries) adds

## How it works

One tool per OPERATION, with the object in `object_type`: `HandlerCreate` with
`object_type: "CLASS"` rather than a `CreateClass` tool. 31 schemas instead of
the object-oriented surface's hundreds, for a host that cannot select tools
per request.

## Tools

### HandlerGet

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Reads a repository object of the type object_type names, or the part of it asked, reads the active enhancement bindings of a repository object, reads whether a repository object holds an unactivated change, and whose, reads a repository object's tree, reads a repository browser node, reads virtual folders, reads an activation run's status, reads an activation run's results. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Available in:** cloud, onprem

**Parameters:**

- `background` — Default false: the result comes in the call, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused. Applies to the repository reads: an object read by object_type, and the parts enhancements, object_structure, node_structure, virtual_folders.
- `object_type` — ABAP object type. SERVICE_BINDING reads the binding definition, metadata and URLs, not source code. UNIT_TEST reads an ABAP Unit run's result. CDS_UNIT_TEST reads a CDS unit test run's result.
- `message_class_name` — Message class name (for a message, the class holding it).
- `msgno` — Message number, as SAP writes it, such as "001".
- `part` — The part to read: source (the source alone), metadata (the ADT metadata document alone), urls (the service and preview URLs), contents (the objects a package holds), fields (the full field list of a table or structure, includes and appends resolved, one call), layout (the XDP of an Adobe form, null when it has none), schema (the XSD of the data provider of an Adobe form); each object type answers the parts it has, and a part outside them is answered with the list of its parts. Three parts read the repository by ADT address: object_structure (the repository tree of an object, such as a CDS view: its nodes and theirs; object_adt_type*, object_name*), node_structure (object_adt_type*, object_name*, node_id, with_short_descriptions) and virtual_folders (object_search_pattern, preselection, facet_order, with_versions, ignore_short_descriptions). Two parts read an activation run by run_id*: activation_status (its status) and activation_results (the messages it produced). Size returns the source address, bytes, lines, source_hash and etag without its text. Absent: the object itself — its source, or its metadata for a type with no source. action_log: the events of a request or task, its objects added and taken out among them. enhancements: active plug-in bindings; supports multiple hosts and nested includes. A class enhancement (ENHO/XH) is not listed: it is among the users of the class. main_programs: the include's main programs. draft: whether each part of the object holds an unactivated change, and whose.
- `parts` — The text elements parts to read: symbols, selections, headings; a class has symbols only. Default: every part of the object. A program's text elements are read in its original language.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `package_name` — Package name.
- `package_names` — Several package names (part contents), read together, as GetPackageContents answers them: at detail terse each package's rows under its '# asked' line, else one entry per package, in the order given.
- `max_results` — Accepted for compatibility (part contents): every member is answered.
- `include_descriptions` — Include each member's description (part contents). The walk's levels are then read as single requests, several at a time, rather than in ADT batch envelopes.
- `class_name` — Class name.
- `interface_name` — Interface name.
- `program_name` — Program name.
- `program` — Main program for INCLUDE enhancement bindings; omit to use the context SAP provides.
- `include_name` — Include name.
- `enhancement_name` — Name of the enhancement implementation: a source code plug-in (source, metadata) or a BAdI implementation (metadata).
- `enhancement_spot` — Name of the enhancement spot. The classes that implement its BAdI are among the users of the interface of the BAdI.
- `text_object` — Text object (TDOBJECT) of a long text, such as VBBK; the other text types set their own.
- `text_name` — Text name (TDNAME) of a SAPscript text, or a pattern with * for any characters.
- `text_id` — Text ID (TDID): DEF a form's definition, TXT its texts, ST a standard text. Not given: every ID.
- `text_language` — SAP's one-character language key (TDSPRAS) as stored. Not given: every language.
- `log_number` — Log number of an application log (LOGNUMBER).
- `log_object` — Log object (SLG0), or a pattern with * for any characters.
- `log_subobject` — Log subobject, or a pattern with *.
- `log_external_id` — A log's external ID (EXTNUMBER), or a pattern with *.
- `log_program` — Program that wrote the log (ALPROG), or a pattern with *.
- `log_transaction` — Transaction code of the log (ALTCODE), or a pattern with *.
- `log_user` — User who wrote the log (ALUSER), or a pattern with *.
- `log_date_from` — Logs written on or after this date (ALDATE), YYYYMMDD.
- `log_date_to` — Logs written on or before this date (ALDATE), YYYYMMDD.
- `log_language` — SAP's one-character language key of the message texts (T100). Not given: no texts.
- `log_messages` — Default true: each log with its messages. false: the headers alone.
- `variant_name` — Variant name, or a pattern with *. Not given: every variant.
- `variant_language` — SAP's one-character language key of the variant texts (VARIT). Not given: no texts.
- `variant_values` — Default true: each variant with its values. false: the headers alone.
- `type_group_name` — Type group name, up to 5 characters.
- `adobe_form_name` — Adobe form name, up to 30 characters.
- `domain_name` — Domain name.
- `data_element_name` — Data element name.
- `table_name` — Table name.
- `structure_name` — Structure name.
- `table_type_name` — Table type name.
- `ddl_name` — DDL source name.
- `function_module_name` — Function module name: GROUP|MODULE, its function group first; or the module alone, with function_group_name or without it: then the group the repository search names.
- `function_group_name` — Function group name. For a function module, its group, beside the module's name.
- `behavior_definition_name` — Behavior definition name.
- `behavior_implementation_name` — Behavior implementation name.
- `metadata_extension_name` — Metadata extension name.
- `service_definition_name` — Service definition name.
- `service_binding_name` — Service binding name.
- `transport_number` — Transport request or task number (TRANSPORT). A request lists the entries of all its tasks; a task lists its own. With part metadata: the request or task itself.
- `run_id` — Run id: a unit test run or an activation run (parts activation_status, activation_results).
- `with_long_polling` — With part activation_status: when true, the status read is held by SAP until the activation run ends, and answers its final status.
- `response_format` — Response format for SERVICE_BINDING reads.
- `version` — "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.
- `object_adt_type` — ADT type code of the object (object_structure) or of the parent node (node_structure).
- `object_name` — Object name (object_structure) or parent name (node_structure); with object_type, the object read, in place of its own name argument (package_name, class_name, …): one of the two, or both naming the same object.
- `node_id` — Node id to expand (node_structure); the root when absent.
- `start_line` — First line of the source to answer, from 1. Without it, from the first line.
- `end_line` — Last line of the source to answer, included. Without it, to the last line.
- `with_short_descriptions` — Include short descriptions (node_structure).
- `object_search_pattern` — Object name pattern (virtual_folders).
- `preselection` — Facet preselections (virtual_folders).
- `facet_order` — Facet order (virtual_folders).
- `with_versions` — Include versions (virtual_folders).
- `ignore_short_descriptions` — Leave out short descriptions (virtual_folders).
- `objects` — Enhancement hosts (part enhancements), used instead of a single object.
- `include_nested` — With part enhancements, also read nested program or function group includes. Those of function modules are left out: read each by the name of its include: L, the name of the group, U and the number of the module.
- `max_includes` — With include_nested true, the number of nested includes to read. Use 0 to read none.
- `detailed` — With part enhancements, select full detail when detail is omitted.
- `include` — Include of a CLASS to read in place of its main source, with part source or size: definitions (local definitions), implementations (local types and implementations), macros, testclasses (local test classes). start_line and end_line then count in that include.

**On ABAP Cloud (`cloud`):** [read-only] Reads a repository object of the type object_type names, or the part of it asked, reads the active enhancement bindings of a repository object, reads whether a repository object holds an unactivated change, and whose, reads a repository object's tree, reads a repository browser node, reads virtual folders, reads an activation run's status, reads an activation run's results. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Parameters (`cloud`):**

- `background` — Default false: the result comes in the call, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused. Applies to the repository reads: an object read by object_type, and the parts enhancements, object_structure, node_structure, virtual_folders.
- `object_type` — ABAP object type. SERVICE_BINDING reads the binding definition, metadata and URLs, not source code. UNIT_TEST reads an ABAP Unit run's result. CDS_UNIT_TEST reads a CDS unit test run's result.
- `message_class_name` — Message class name (for a message, the class holding it).
- `msgno` — Message number, as SAP writes it, such as "001".
- `part` — The part to read: source (the source alone), metadata (the ADT metadata document alone), urls (the service and preview URLs), contents (the objects a package holds), fields (the full field list of a table or structure, includes and appends resolved, one call); each object type answers the parts it has, and a part outside them is answered with the list of its parts. Three parts read the repository by ADT address: object_structure (the repository tree of an object, such as a CDS view: its nodes and theirs; object_adt_type*, object_name*), node_structure (object_adt_type*, object_name*, node_id, with_short_descriptions) and virtual_folders (object_search_pattern, preselection, facet_order, with_versions, ignore_short_descriptions). Two parts read an activation run by run_id*: activation_status (its status) and activation_results (the messages it produced). Size returns the source address, bytes, lines, source_hash and etag without its text. Absent: the object itself — its source, or its metadata for a type with no source. action_log: the events of a request or task, its objects added and taken out among them. enhancements: active plug-in bindings; supports multiple hosts and nested includes. A class enhancement (ENHO/XH) is not listed: it is among the users of the class. main_programs: the include's main programs. draft: whether each part of the object holds an unactivated change, and whose.
- `parts` — The text elements parts to read: symbols, selections, headings; a class has symbols only. Default: every part of the object. A program's text elements are read in its original language.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `package_name` — Package name.
- `package_names` — Several package names (part contents), read together, as GetPackageContents answers them: at detail terse each package's rows under its '# asked' line, else one entry per package, in the order given.
- `max_results` — Accepted for compatibility (part contents): every member is answered.
- `include_descriptions` — Include each member's description (part contents). The walk's levels are then read as single requests, several at a time, rather than in ADT batch envelopes.
- `class_name` — Class name.
- `interface_name` — Interface name.
- `program_name` — Program name.
- `program` — Main program for INCLUDE enhancement bindings; omit to use the context SAP provides.
- `include_name` — Include name.
- `enhancement_name` — Name of the enhancement implementation: a source code plug-in (source, metadata) or a BAdI implementation (metadata).
- `enhancement_spot` — Name of the enhancement spot. The classes that implement its BAdI are among the users of the interface of the BAdI.
- `text_object` — Text object (TDOBJECT) of a long text, such as VBBK; the other text types set their own.
- `text_name` — Text name (TDNAME) of a SAPscript text, or a pattern with * for any characters.
- `text_id` — Text ID (TDID): DEF a form's definition, TXT its texts, ST a standard text. Not given: every ID.
- `text_language` — SAP's one-character language key (TDSPRAS) as stored. Not given: every language.
- `log_number` — Log number of an application log (LOGNUMBER).
- `log_object` — Log object (SLG0), or a pattern with * for any characters.
- `log_subobject` — Log subobject, or a pattern with *.
- `log_external_id` — A log's external ID (EXTNUMBER), or a pattern with *.
- `log_program` — Program that wrote the log (ALPROG), or a pattern with *.
- `log_transaction` — Transaction code of the log (ALTCODE), or a pattern with *.
- `log_user` — User who wrote the log (ALUSER), or a pattern with *.
- `log_date_from` — Logs written on or after this date (ALDATE), YYYYMMDD.
- `log_date_to` — Logs written on or before this date (ALDATE), YYYYMMDD.
- `log_language` — SAP's one-character language key of the message texts (T100). Not given: no texts.
- `log_messages` — Default true: each log with its messages. false: the headers alone.
- `variant_name` — Variant name, or a pattern with *. Not given: every variant.
- `variant_language` — SAP's one-character language key of the variant texts (VARIT). Not given: no texts.
- `variant_values` — Default true: each variant with its values. false: the headers alone.
- `type_group_name` — Type group name, up to 5 characters.
- `domain_name` — Domain name.
- `data_element_name` — Data element name.
- `table_name` — Table name.
- `structure_name` — Structure name.
- `table_type_name` — Table type name.
- `ddl_name` — DDL source name.
- `function_module_name` — Function module name: GROUP|MODULE, its function group first; or the module alone, with function_group_name or without it: then the group the repository search names.
- `function_group_name` — Function group name. For a function module, its group, beside the module's name.
- `behavior_definition_name` — Behavior definition name.
- `behavior_implementation_name` — Behavior implementation name.
- `metadata_extension_name` — Metadata extension name.
- `service_definition_name` — Service definition name.
- `service_binding_name` — Service binding name.
- `transport_number` — Transport request or task number (TRANSPORT). A request lists the entries of all its tasks; a task lists its own. With part metadata: the request or task itself.
- `run_id` — Run id: a unit test run or an activation run (parts activation_status, activation_results).
- `with_long_polling` — With part activation_status: when true, the status read is held by SAP until the activation run ends, and answers its final status.
- `response_format` — Response format for SERVICE_BINDING reads.
- `version` — "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.
- `object_adt_type` — ADT type code of the object (object_structure) or of the parent node (node_structure).
- `object_name` — Object name (object_structure) or parent name (node_structure); with object_type, the object read, in place of its own name argument (package_name, class_name, …): one of the two, or both naming the same object.
- `node_id` — Node id to expand (node_structure); the root when absent.
- `start_line` — First line of the source to answer, from 1. Without it, from the first line.
- `end_line` — Last line of the source to answer, included. Without it, to the last line.
- `with_short_descriptions` — Include short descriptions (node_structure).
- `object_search_pattern` — Object name pattern (virtual_folders).
- `preselection` — Facet preselections (virtual_folders).
- `facet_order` — Facet order (virtual_folders).
- `with_versions` — Include versions (virtual_folders).
- `ignore_short_descriptions` — Leave out short descriptions (virtual_folders).
- `objects` — Enhancement hosts (part enhancements), used instead of a single object.
- `include_nested` — With part enhancements, also read nested program or function group includes. Those of function modules are left out: read each by the name of its include: L, the name of the group, U and the number of the module.
- `max_includes` — With include_nested true, the number of nested includes to read. Use 0 to read none.
- `detailed` — With part enhancements, select full detail when detail is omitted.
- `include` — Include of a CLASS to read in place of its main source, with part source or size: definitions (local definitions), implementations (local types and implementations), macros, testclasses (local test classes). start_line and end_line then count in that include.

### HandlerGetPartial

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Reads the structure of a source object, chosen elements of it, or a chosen range of it.

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — ABAP object type. For a function module outline, browse its function group. CLASS: its structure (interfaces, attributes, methods, events, types, macros, local classes), chosen elements, its methods listed, its definition or one method by name. INTERFACE: its structure (types, attributes, methods, events) or chosen elements. PROGRAM: its structure (includes, data, types, forms, events, local classes, macros, screens), chosen elements, its events or forms listed, its main source or one event or form by name. INCLUDE: the structure of the program or function group it belongs to, or its chosen elements. FUNCTION_GROUP: its structure (function modules, includes, data, forms, dialog modules, screens) or chosen elements. FUNCTION_MODULE: its source code or a range of it, or its parameters.
- `object_name` (required) — ABAP object name.
- `function_group_name` — Enclosing function group of a function module; without it, the group the repository search names.
- `version` — "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.
- `targets` — Element addresses, each the element's ADT type and name as the outline gives them, or outline refs (copy refs verbatim); omit targets to browse the outline, omit view, filters and pagination with targets, and select one target for a range.
- `start_line` — First line to read: with targets counted from the element (1 its first line); with read the include line, as list and the answer's first_line give it.
- `end_line` — Inclusive last line to read, in the numbering start_line uses.
- `detail` — "terse" (default) identifiers and summaries; "full" whole answer.
- `element_types` — Index or parts view: keep these ADT element types.
- `element_name` — Index or parts view: exact element name or a * mask, case ignored.
- `parent` — Index or parts view: keep children of this enclosing element name, case ignored.
- `source_of` — Parts view: ADT element types whose source comes with the elements.
- `view` — Outline view. Without a filter or page size, defaults to kinds (counts by type and include). With a filter or page size, defaults to index (element names and source addresses or refs where available). Parts includes element interfaces.
- `limit` — Maximum number of elements in an index page.
- `offset` — Zero-based index offset. Requires limit. Use next_offset from the previous page with the same filters.
- `read` — One unit by name instead of targets: CLASS_DEFINITION of a CLASS; METHOD_DEFINITION of a CLASS; METHOD_BODY of a CLASS; MAIN_PROGRAM of a PROGRAM; EVENT_BODY of a PROGRAM; FORM_BODY of a PROGRAM; FUNCTION_MODULE_SIGNATURE of a FUNCTION_MODULE or its group with name the module; FUNCTION_MODULE_BODY of a FUNCTION_MODULE or its group with name the module. With it start_line and end_line are include lines, as list gives them.
- `name` — With a read that names its unit (a method, an event, a form, a function module): the unit's name (a function module read of a FUNCTION_MODULE: its object_name, the same name optional here).
- `occurrence` — With an event read: which block of a repeated event name in its include, from 1, as list gives it.
- `include` — With an event read: the include list names the event under, for a name found in several includes.
- `local_class` — With a method read: the local or test class the method belongs to, as list names it; omit for the class's own methods.
- `list` — Unit names with their include and first and last line: METHODS of a CLASS; EVENTS of a PROGRAM; FORMS of a PROGRAM.

### HandlerSystem

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Searches ABAP source for text in the objects named, a program (PROG) with its includes (PROG), or in packages (DEVC) when its object is unknown, finds repository objects by name, finds where a repository object is used, reads a package (DEVC) with its subpackages and their objects, reads a user's transports, runs ATC checks on objects and packages (DEVC), reads the status of an ATC run, reads an ATC run's findings, reads the stored ATC results, reads one stored ATC result with its findings, reads the ABAP keyword documentation. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives. An ATC run and its status answer in the call, on the instance's connection. The source search reads every source of the packages it is given, seconds per package and longer for a wide mask such as /FTI/*; where-used, an object's outline or a read of a known object come first.

**Available in:** cloud, onprem

**Parameters:**

- `background` — Default false: the result comes in the call, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused. atc_run and atc_status answer in the call, and true is refused there.
- `action` (required) — The read or ATC run: search_source (ABAP source text in the objects named, a program with its includes, or in packages when its location is unknown), search_object (objects by name or mask), where_used (the objects that use an object), package_tree (a package tree), transports (transport requests), atc_run (start an ATC run), atc_status (the status of an ATC run), atc_findings (the findings of an ATC run), atc_results (the stored ATC results), atc_result (one stored ATC result), keyword_documentation (the ABAP keyword documentation).
- `query` — search_source: primary substring to match (case-insensitive, ABAP CS). keyword_documentation: a word or phrase to search the documentation for; give query or topic, not both.
- `topic` — keyword_documentation: a topic name, as a documentation link of an earlier answer carries it (its object); give query or topic, not both.
- `topic_version` — keyword_documentation: the version that documentation link carries, sent as given; taken only with topic.
- `language` — keyword_documentation: the documentation's language, as a link carries it or as asked; without it, the system's default answers.
- `query2` — search_source: a second substring; when set, both query and query2 must appear on the same line.
- `exclude` — search_source: substrings; a line containing any of them is dropped. Absent, no line is dropped.
- `packages` — search_source: packages to scan (give this or source_objects), each an exact package name or a mask (`*` zero or more characters, `?` one character; `+`, `_`, `%` and `#` are characters of the name). A mask walks every package it matches, each with its subpackages unless include_subpackages is false: the more packages it matches, the longer the search runs. Every package is listed before the first source is read, so max_hits does not shorten that part: narrow a wide mask, or run the search in the background.
- `include_subpackages` — search_source: recurse into subpackages (default true). package_tree: expand subpackages recursively (default true).
- `object_filter` — search_source: glob applied to object names within each package (e.g. "Z*").
- `object_types` — search_source: object types to scan, by main type; PROG scans programs with their includes (default all of them).
- `search_object_types` — search_object: several types at once, each one object_type takes: one search per type, the objects found answered together; give this or object_type.
- `source_objects` — search_source: the objects to search, when you know where the text is (give this or packages): a program or an include with every include its source names, down to the last; a function group with its modules and includes; a class with its local includes; any other with its source. Each hit names its include or part. Not with include_subpackages, object_filter or object_types.
- `exclude_comments` — search_source: skip col-1 '*' and full-line '"' comment lines (default false).
- `max_hits_per_object` — search_source: the most hits answered per object; absent, every hit.
- `max_hits` — search_source: the most hits of the whole answer in scan order, after max_hits_per_object. At the limit no new targets start. With single requests, in-flight targets finish. Absent, every object is read and every hit answered.
- `answer` — search_source: what each hit is answered as: lines (the default at detail terse), snippets (the default at medium and full) or objects.
- `version` — search_source: the version every source is read at (default active).
- `object_name` — search_object: object name or mask (e.g. 'MARA*'). where_used: name of the object (with object_type), a function module as 'GROUP|FM_NAME' or its name alone, a message (MSAG/NN) as 'CLASS|NUMBER'; a use by a name held in a variable is not listed.
- `object_type` — search_object: Optional: restrict the search to one type: a name of the system's object types list — a main type, an alias of one subtype or a group — or an ADT type code, which stands for the name that selects it, either case; or a name standing for a code, written in lower case, read as its code: view is a CDS view (DDLS), dbview a dictionary view (VIEW). A value in upper case is a search name or a code first, so VIEW is the dictionary views; it is a name only when it is neither (CLASS is class). A logical database's program (SAPDB<ldb>) is filed as LDBA, not PROG: search it with LDBA or untyped. where_used: Type of the ABAP object: an ADT type code of the where-used scope (either case), or a name standing for one. A function module and a message (MSAG/NN) are named as object_name says. PROG/PX is a program's or a function group's text elements; container says which. A name is written in lower case: view is a CDS view (DDLS/DF). A value in upper case is a code, a main type or a search name of the system's object types list first, so VIEW is the dictionary views (VIEW/DV); it is a name only when it is none of these (CLASS is class). A main type, the part of a code before its slash, stands for its code when exactly one code of the scope has it. In upper case, a search name of the system's object types list stands for the code its list item has.
- `container` — where_used: with object_type PROG/PX, required: whose text elements they are, program or function_group; taken by PROG/PX alone.
- `maxResults` — search_object: most results to read; absent, SAP gives at most 200.
- `detail` — search_source, search_object, where_used, package_tree, transports, atc_findings, atc_results, atc_result, keyword_documentation: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` — where_used: several objects, read together (give this or object_name and object_type); the type filters apply to every object.
- `enable_all_types` — where_used: true selects every object type of the where-used scope (default false, the SAP default scope).
- `enable_only_types` — where_used: the only ADT object types searched, codes of the object's where-used scope.
- `disable_types` — where_used: ADT object types removed from the scope.
- `in_object` — where_used: one object that uses it, as a where-used answer names it (type and name): the answer is then its usages only, each with its method or section and source line; once per using object whose code lines are wanted.
- `object_identifiers` — where_used: the usages whose source lines are wanted, each by its object_identifier as an answer at detail full gives it: only the lines are read, no list, a few per call (4 was fastest, measured); taken alone, not with an object, objects, in_object or a type filter.
- `package_name` — package_tree: package name (give this or package_names).
- `package_names` — package_tree: several package names, read together (give this or package_name).
- `max_depth` — package_tree: maximum depth of the walk; absent, every level.
- `include_descriptions` — package_tree: each object's description in the answer (default false).
- `debug` — package_tree: diagnostic metadata in the answer (counts, types, hierarchy; default false).
- `user` — transports: the SAP user id whose requests are listed (default the session's user).
- `modifiable_only` — transports: only modifiable (unreleased) requests (default true).
- `atc_objects` — atc_run: The objects to check. One run may cover several; each needs a name and a type.
- `check_variant` — atc_run: ATC check variant. Omitted, the system's own default variant is used.
- `max_findings` — atc_run: Cap on findings the run records (maximumVerdicts). A whole number, at least 1. Absent, SAP's own.
- `wait` — atc_run: Hold the request until the checks finish and answer the finding counts. Default false: the run starts and answers a run_id to poll.
- `run_id` — atc_status: run id an ATC run that did not wait answered.
- `worklist_id` — atc_findings: worklist identifier an ATC run answered.
- `created_by` — atc_results: whose results: a user name, or * for every user.
- `central_only` — atc_results: true lists central results only.
- `age_min` — atc_results: youngest age to list, in days.
- `age_max` — atc_results: oldest age to list, in days.
- `display_id` — atc_result: display ID of a stored ATC result.

### HandlerRepository

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Reads the system’s inactive objects, transaction code properties, ADT types, known repository objects and DDIC types. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — inactive_objects: List the system’s inactive repository objects. transaction: Read the properties of a transaction code (TCODE). Give transaction_name. adt_types: Discover ADT repository type codes. describe: Describe repository objects by their known names. Give objects, each with name and optional type. object_list: List every object inside a program, class or function group. Give parent_type and parent_name, or objects with those fields. structures: Find which DDIC structures are nested or appended. Give structure_name or structure_names. type_info: Look up a type when the DDIC kind is unknown. Give type_name.
- `detail` — inactive_objects, transaction, adt_types, describe, object_list, structures: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `transaction_name` — transaction: Name of the ABAP transaction.
- `max_item_count` — adt_types: Most object types to read. Absent: SAP gives at most 100; the largest count it accepts is 2147483647.
- `objects` — describe: entries with name, type. object_list: entries with parent_type, parent_name.
- `parent_name` — object_list: Parent object name. Give with parent_type, or use objects.
- `parent_type` — object_list: Parent object type.
- `with_short_descriptions` — object_list: With detail medium or full: read each object's description from its metadata (default: true).
- `structure_name` — structures: Structure name (or give structure_names).
- `structure_names` — structures: Several structure names, read together (give this or structure_name).
- `version` — structures: "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.
- `include_extensions` — structures: Also find extension (append) structures via where-used. Default true. Set false to skip the (slower) where-used lookups and return includes only.
- `type_name` — type_info: Name of the ABAP type.
- `include_structure_fallback` — type_info: When true (default), the name is also read as a DDIC structure; false leaves the structure read out.
- `background` — Default false: the result comes in the call, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused. Applies only to describe, object_list, structures.

### HandlerVersionHistory

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Lists an object’s historical versions, reads one version or compares two versions.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — list: List an object’s historical versions. Give object_type and object_name. source: Read one historical version by its content URI. Give object_type and content_uri. diff: Compare two historical versions by their content URIs. Give object_type, content_uri_from and content_uri_to.
- `object_type` (required) — Repository kind. The list reads an enhancement as a source code plug-in. Read the versions of class-enhancement includes as include. For content reads, use the kind named in the list.
- `object_name` — list: Object name.
- `function_group_name` — list: Owning group of a function module. GROUP|MODULE in object_name also identifies it.
- `detail` — list: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `content_uri` — source: Content address from the object's version history on the connected system.
- `content_uri_from` — diff: Content address of the OLD/base version from the object's version history on the connected system.
- `content_uri_to` — diff: Content address of the NEW/compare version from the object's version history on the connected system.

**On ABAP Cloud (`cloud`):** [read-only] Lists an object’s historical versions, reads one version or compares two versions.

**Parameters (`cloud`):**

- `action` (required) — list: List an object’s historical versions. Give object_type and object_name. source: Read one historical version by its content URI. Give object_type and content_uri. diff: Compare two historical versions by their content URIs. Give object_type, content_uri_from and content_uri_to.
- `object_type` (required) — Repository kind. The list reads an enhancement as a source code plug-in. For content reads, use the kind named in the list.
- `object_name` — list: Object name.
- `function_group_name` — list: Owning group of a function module. GROUP|MODULE in object_name also identifies it.
- `detail` — list: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `content_uri` — source: Content address from the object's version history on the connected system.
- `content_uri_from` — diff: Content address of the OLD/base version from the object's version history on the connected system.
- `content_uri_to` — diff: Content address of the NEW/compare version from the object's version history on the connected system.

### HandlerValidate

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Validates the name of a new repository object of the type object_type names.

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — Type of the new object whose name is validated. FUNCTION_MODULE requires description. BEHAVIOR_DEFINITION requires package_name and description. BEHAVIOR_IMPLEMENTATION requires package_name. METADATA_EXTENSION requires package_name and description. SERVICE_BINDING requires package_name.
- `object_name` (required) — Required object name; a function module is named GROUP|MODULE. For SERVICE_BINDING, the service binding name.
- `package_name` — Package of the object to validate; object_type says which types require it.
- `super_package` — Super package of the package to validate (PACKAGE).
- `superclass` — Superclass of the class to validate (CLASS).
- `description` — Object description used during validation; object_type says which types require it.
- `behavior_definition` — Behavior definition the behavior implementation is for (BEHAVIOR_IMPLEMENTATION).
- `root_entity` — CDS root entity of the behavior definition to validate. Required for BEHAVIOR_DEFINITION.
- `implementation_type` — Implementation type of the behavior definition to validate (Managed, Unmanaged, Abstract or Projection). Required for BEHAVIOR_DEFINITION.
- `service_definition_name` — Required when object_type=SERVICE_BINDING. Service definition paired with the binding.
- `service_binding_version` — Optional service binding version for SERVICE_BINDING.

### HandlerCheckRun

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Checks the syntax of a repository object of the type object_type names.

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — Object type. CLASS takes source_code. STRUCTURE takes source_code. DDL takes source_code.
- `object_name` (required) — Object name. A function module is named GROUP|MODULE, its function group first, or alone: then the group the repository search names.
- `version` — Version to syntax-check.
- `source_code` — Source to check instead of the saved one; nothing is saved; object_type says which types take it.

### HandlerDeletionCheck

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Checks whether a repository object of the type object_type names can be deleted.

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — Object type. CDS_UNIT_TEST checks the CDS view's global test class. MESSAGE_CLASS checks it with all its messages.
- `object_name` (required) — Object name. A function module is named GROUP|MODULE, its function group first, or alone: then the group the repository search names.

### HandlerUnitTestStatus

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Reads the status of an ABAP Unit test run by its id.

**Available in:** cloud, onprem

**Parameters:**

- `run_id` (required) — Unit test run id.
- `with_long_polling` — Use long polling while waiting for completion.

### HandlerUnitTestResult

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Reads the result of an ABAP Unit test run by its id.

**Available in:** cloud, onprem

**Parameters:**

- `run_id` (required) — Unit test run id.
- `with_navigation_uris` — Include ADT navigation URIs in the result payload.
- `format` — Result format.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

### HandlerCdsUnitTestStatus

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Reads the status of a CDS unit test run by its id.

**Available in:** cloud, onprem

**Parameters:**

- `run_id` (required) — Unit test run id.
- `with_long_polling` — Use long polling while waiting for completion.

### HandlerCdsUnitTestResult

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Reads the result of a CDS unit test run by its id.

**Available in:** cloud, onprem

**Parameters:**

- `run_id` (required) — Unit test run id.
- `with_navigation_uris` — Include ADT navigation URIs in the result payload.
- `format` — Result format.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

### HandlerProfile

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Lists the ABAP profiler traces recorded in the system, reads a profiler trace view, analyzes a profiler trace view. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The profiler work: list (the profiler traces recorded), view (one view of a trace, by its id).
- `trace_id_or_uri` — view: required. Profiler trace id or URI.
- `view` — view: required. Profiler trace view kind.
- `mode` — view: "raw" returns the parsed trace payload as-is (default); name, limit and offset cut its items, offset with limit only, and next_offset of a page is the next page's offset with the same filters. "analyze" returns a compact summary instead — totals plus the top-ranked entries — via the same trace view; top counts its entries, absent every row, ranked.
- `with_system_events` — view: Include system events in analysis.
- `id` — view: Optional statement/access id.
- `with_details` — view: Include detailed payload.
- `auto_drill_down_threshold` — view: Auto drill-down threshold.
- `name` — view: Mode "raw": keep the items whose name holds this text, case ignored: a hit list item by its description and its calling and called programs, a statement by its text and its calling program, a database access by its table and its SQL.
- `detail` — list: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `top` — view: The most entries to answer, ranked first.
- `limit` — view: The most items to answer, from offset.
- `offset` — view: The items to skip before the first answered, from 0.
- `background` — view: Default false: the result comes in the call, however long it takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.

### HandlerFeed

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Lists one page of the dumps, system messages or SAP Gateway errors, newest first, reads one dump or Gateway error by its link from a feed page. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The read: list (one page of a feed, at most 100 entries, 100 when top is absent), view (one dump or Gateway error, by its link).
- `feed_type` — list: Which runtime feed to list; the ABAP short dumps when omitted.
- `user` — list: Entries of this user.
- `runtime_error` — list: Dumps whose runtime error contains this text, in any case.
- `exception` — list: Dumps whose exception class contains this text, in any case.
- `object_name` — list: Dumps whose terminated object name contains this text, in any case.
- `package` — list: Dumps whose object package contains this text, in any case.
- `component` — list: Dumps whose application component contains this text, in any case.
- `service` — list: Gateway errors of this service (its technical name), exact match. Gateway errors only.
- `from` — list: Start of time range (YYYYMMDDHHMMSS, UTC). The gateway_errors feed ignores it and serves only its newest errors: where they do not reach from, the errors are read from the log tables /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG when the table lists allow them (# route sql), else the answer says first it is partial (# partial).
- `to` — list: End of time range (YYYYMMDDHHMMSS), inclusive: the page holds the entries up to that second; a previous answer's next_to is the next page's to, and that page starts at the boundary second, inclusive.
- `link` — view: The link of a dump or Gateway error, as a feed page gives it: a dump's dump_id or URI, or a Gateway error's link. Or give opid with detail_kind (at detail full).
- `opid` — view: A Gateway error's opid, as a feed page gives it: with detail_kind, that error's detail.
- `detail_kind` — view: The Gateway error's detail_kind, as a feed page gives it. Required with opid.
- `dump_view` — view: For a dump: "summary" — runtime error, exception, terminated program, time, user and termination position; "default" (default) — that summary and the parsed dump; "formatted" — the dump as formatted text: without dump_sections the summary and the index of its sections, with dump_sections those sections.
- `dump_sections` — view: With dump_view "formatted": the sections to read — their indexes, as the formatted view without dump_sections numbers them — or "all" for the whole text (it runs to hundreds of kilobytes).
- `top` — list: The most entries to answer, ranked first.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `background` — Default false: the result comes in the call, however long it takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.

### HandlerServiceBindingListTypes

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Lists the service binding (SRVB) types the system offers, such as OData V2 and OData V4, in the format asked.

**Available in:** cloud, onprem

**Parameters:**

- `response_format` — Response format for protocol types list.

### HandlerServiceBindingValidate

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Validates a new OData service binding (SRVB) for a service definition (SRVD), in the package (DEVC) and version given, by SAP's transport check of its name and package.

**Available in:** cloud, onprem

**Parameters:**

- `service_binding_name` (required) — Service binding name to validate.
- `service_definition_name` (required) — Service definition name to pair with binding.
- `service_binding_version` — Service binding version.
- `package_name` (required) — The binding's package, which the validation checks.
- `description` — Binding description.

### HandlerGetData

**Half:** `@mcp-abap-adt/compact-readonly-entries` (`compactDataEntries`). **Opt-in:** served only by a binary started with `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`); off by default. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems; whether to enable it is the customer's decision.

**Description:** [read-only] Reads the data of an ABAP database table (TABL) or CDS view (DDLS), or the data an ABAP SQL SELECT selects, up to the number of records asked. Runs on an ABAP session of its own; by default its result comes back in the call. With background true the run goes on after the call, and its result comes back under the run_handle the call gives.

**Available in:** cloud, onprem

**Parameters:**

- `background` — Default false: the result comes in the call, however long it takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.
- `object_name` — Without sql_query: the table or CDS view read, all columns. The exact name of the object.
- `sql_query` — ABAP SQL SELECT naming the columns, conditions and order to read.
- `max_rows` (required) — Most records to read, required. SAP refuses 0, and the largest count it accepts is 2147483646.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

### HandlerCreate

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Creates a repository object of the type object_type names.

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — ABAP object type.
- `message_class_name` — Message class name (for a message, the class holding it).
- `msgno` — Message number, as SAP writes it, such as "001".
- `msgtext` — Message text. May contain placeholders &1 &2 &3 &4 (or &).
- `self_explanatory` — Mark the message as self-explanatory (no long text needed).
- `class_name` — ABAP class name. A behavior implementation is named by its behavior pool class.
- `behavior_definition` — Behavior definition the implementation is for (BEHAVIOR_IMPLEMENTATION, required there).
- `program_name` — ABAP program name.
- `domain_name` — ABAP domain name.
- `function_module_name` — ABAP function module name.
- `function_group_name` — ABAP function group name. For a function module, its function group.
- `package_name` — ABAP package name.
- `ddl_name` — DDL source name (CDS view, AMDP table function, etc.).
- `description` — Human-readable object description.
- `transport_request` — Transport request id (if required by system).
- `master_language` — Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `super_package` — PACKAGE create. Optional: the package this package belongs to, which must exist (SAP creates the package with no super package when the named one is missing). Without one the package is top level, which SAP allows for a structure package or a package in software component LOCAL ($ or TEST names, no transport layer); in an ABAP Cloud software component the top level is a structure package (SAP answers TR 462 to any other).
- `package_type` — Package type (PACKAGE create).
- `software_component` — Software component (PACKAGE create).
- `transport_layer` — Transport layer (PACKAGE create).
- `record_changes` — Record changes (PACKAGE create).
- `application_component` — Application component (PACKAGE create).
- `superclass` — Superclass name (CLASS create).
- `final` — Mark the class final (CLASS create).
- `create_protected` — Protected constructor (CLASS create).
- `application` — Application area (PROGRAM create).
- `table_name` — Table name.
- `structure_name` — Structure name.
- `data_element_name` — Data element name.
- `interface_name` — Interface name.
- `include_name` — Include name.
- `type_group_name` — Type group name, up to 5 characters.
- `adobe_form_name` — Adobe form name, up to 30 characters.
- `abap_language_version` — The form's ABAP language version: "cloudDevelopment" for a form printed through the released form API, "standard" otherwise. Absent, SAP's default (standard). Taken by ADOBE_FORM create.
- `table_type_name` — Table type name.
- `service_definition_name` — Service definition name. For a service binding, the definition it binds.
- `service_binding_name` — Service binding name.
- `service_name` — Service name of the binding (SERVICE_BINDING create); the binding name when absent.
- `service_version` — Service version of the binding (SERVICE_BINDING create); 0001 when absent.
- `binding_variant` — Binding variant (SERVICE_BINDING create); ODATA_V4_UI when absent.
- `name` — Object name for handlers that require a generic `name` (behavior definition, metadata extension).
- `implementation_type` — Behavior definition implementation type.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

**On ABAP Cloud (`cloud`):** Creates a repository object of the type object_type names.

**Parameters (`cloud`):**

- `object_type` (required) — ABAP object type.
- `message_class_name` — Message class name (for a message, the class holding it).
- `msgno` — Message number, as SAP writes it, such as "001".
- `msgtext` — Message text. May contain placeholders &1 &2 &3 &4 (or &).
- `self_explanatory` — Mark the message as self-explanatory (no long text needed).
- `class_name` — ABAP class name. A behavior implementation is named by its behavior pool class.
- `behavior_definition` — Behavior definition the implementation is for (BEHAVIOR_IMPLEMENTATION, required there).
- `domain_name` — ABAP domain name.
- `function_module_name` — ABAP function module name.
- `function_group_name` — ABAP function group name. For a function module, its function group.
- `package_name` — ABAP package name.
- `ddl_name` — DDL source name (CDS view, AMDP table function, etc.).
- `description` — Human-readable object description.
- `transport_request` — Transport request id (if required by system).
- `master_language` — Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `super_package` — PACKAGE create. Optional: the package this package belongs to, which must exist (SAP creates the package with no super package when the named one is missing). Without one the package is top level, which SAP allows for a structure package or a package in software component LOCAL ($ or TEST names, no transport layer); in an ABAP Cloud software component the top level is a structure package (SAP answers TR 462 to any other).
- `package_type` — Package type (PACKAGE create).
- `software_component` — Software component (PACKAGE create).
- `transport_layer` — Transport layer (PACKAGE create).
- `record_changes` — Record changes (PACKAGE create).
- `application_component` — Application component (PACKAGE create).
- `superclass` — Superclass name (CLASS create).
- `final` — Mark the class final (CLASS create).
- `create_protected` — Protected constructor (CLASS create).
- `table_name` — Table name.
- `structure_name` — Structure name.
- `data_element_name` — Data element name.
- `interface_name` — Interface name.
- `table_type_name` — Table type name.
- `service_definition_name` — Service definition name. For a service binding, the definition it binds.
- `service_binding_name` — Service binding name.
- `service_name` — Service name of the binding (SERVICE_BINDING create); the binding name when absent.
- `service_version` — Service version of the binding (SERVICE_BINDING create); 0001 when absent.
- `binding_variant` — Binding variant (SERVICE_BINDING create); ODATA_V4_UI when absent.
- `name` — Object name for handlers that require a generic `name` (behavior definition, metadata extension).
- `implementation_type` — Behavior definition implementation type.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

### HandlerUpdate

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Updates a repository object of the type object_type names. Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header).

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — ABAP object type. SERVICE_BINDING publishes or unpublishes the binding. MESSAGE_CLASS updates its description under a lock of its own. MESSAGE_CLASS_MESSAGE updates one message under locks of its own, creating it when the message class lacks it.
- `message_class_name` — Message class name (for a message, the class holding it).
- `msgno` — Message number, as SAP writes it, such as "001".
- `msgtext` — Message text. May contain placeholders &1 &2 &3 &4 (or &).
- `self_explanatory` — Mark the message as self-explanatory (no long text needed).
- `description` — The new short description of a message class, or the long description of a message.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `lock_handle` — The lock handle of the object (for a class include, of the class): the write is sent under it. Required, except for a message class or a message, whose update takes its own locks.
- `transport_request` — Transport request id, sent as the write's corrNr (the types whose description names it).
- `class_name` — ABAP class name.
- `program_name` — ABAP program name.
- `domain_name` — ABAP domain name.
- `function_module_name` — ABAP function module name.
- `function_group_name` — ABAP function group name.
- `package_name` — ABAP package name.
- `ddl_name` — DDL source name (CDS view, AMDP table function, etc.).
- `source_code` — The content written: the source, or the whole metadata document for a type written as one, or for an INCLUDE with part metadata its metadata document.
- `part` — The part written: for an INCLUDE source (when absent) its source, metadata its metadata document; for an ADOBE_FORM (required) metadata its metadata document as read back (source_code), layout its XDP (layout), source its data provider (data_provider); SAP keeps a form's writes only in this order: metadata, layout, source. No other type takes it.
- `ddl_source` — Complete DDL source code (for DDL update).
- `table_name` — Table name.
- `structure_name` — Structure name.
- `data_element_name` — Data element name.
- `interface_name` — Interface name.
- `include_name` — Include name.
- `type_group_name` — Type group name, up to 5 characters.
- `adobe_form_name` — Adobe form name, up to 30 characters.
- `data_provider` — The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER). The content of ADOBE_FORM part source: the tool sets it in the inactive source.
- `layout` — The layout, a whole XDP document (UTF-8). The content of ADOBE_FORM part layout, replacing the form's.
- `table_type_name` — Table type name.
- `service_definition_name` — Service definition name.
- `service_binding_name` — Service binding name.
- `service_name` — Published service name (SERVICE_BINDING, an OData V2 binding).
- `service_version` — Published service version (SERVICE_BINDING, an OData V2 binding). Default 0001.
- `name` — Object name for handlers that require a generic `name` (behavior definition, metadata extension).
- `ddl_code` — Complete DDL source code of the table or structure.
- `implementation_code` — Behavior implementation methods source code. The main source of the behavior pool is written as CLASS.
- `test_class_source` — ABAP source of the local test classes of a unit test.
- `test_class_code` — Updated source for the local test class.
- `local_types_code` — Updated source for class local types.
- `definitions_code` — Updated source for class local definitions.
- `macros_code` — Updated source for class local macros.
- `binding_variant` — Service binding variant (service binding update).
- `desired_publication_state` — Target publication state (service binding update).
- `data_class` — Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.
- `size_category` — Size category, a digit from 0 to 9.
- `buffering` — Buffering; each field given replaces the stored one.
- `storage_type` — Storage type.
- `sharing_type` — Sharing type.
- `load_unit` — Load unit.
- `translation` — Translation value; the translation flags keep their stored values.
- `logging_enabled` — Whether changes to the table data are logged.
- `is_writable_by_amdp` — TABLE_SETTINGS on the cloud: true allows AMDP writes; activation then needs buffering N, logging off and no replacement object.
- `symbols` — The text symbols: the whole list; symbols left out are deleted.
- `selections` — The selection texts (programs and function groups): the whole list; texts left out are deleted.
- `headings` — The list header and four column headers (programs and function groups); a heading given empty or left out is deleted.

**On ABAP Cloud (`cloud`):** Updates a repository object of the type object_type names. Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header).

**Parameters (`cloud`):**

- `object_type` (required) — ABAP object type. SERVICE_BINDING publishes or unpublishes the binding. MESSAGE_CLASS updates its description under a lock of its own. MESSAGE_CLASS_MESSAGE updates one message under locks of its own, creating it when the message class lacks it.
- `message_class_name` — Message class name (for a message, the class holding it).
- `msgno` — Message number, as SAP writes it, such as "001".
- `msgtext` — Message text. May contain placeholders &1 &2 &3 &4 (or &).
- `self_explanatory` — Mark the message as self-explanatory (no long text needed).
- `description` — The new short description of a message class, or the long description of a message.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `lock_handle` — The lock handle of the object (for a class include, of the class): the write is sent under it. Required, except for a message class or a message, whose update takes its own locks.
- `transport_request` — Transport request id, sent as the write's corrNr (the types whose description names it).
- `class_name` — ABAP class name.
- `domain_name` — ABAP domain name.
- `function_module_name` — ABAP function module name.
- `function_group_name` — ABAP function group name.
- `package_name` — ABAP package name.
- `ddl_name` — DDL source name (CDS view, AMDP table function, etc.).
- `source_code` — The content written: the source, or the whole metadata document for a type written as one, or for an INCLUDE with part metadata its metadata document.
- `ddl_source` — Complete DDL source code (for DDL update).
- `table_name` — Table name.
- `structure_name` — Structure name.
- `data_element_name` — Data element name.
- `interface_name` — Interface name.
- `table_type_name` — Table type name.
- `service_definition_name` — Service definition name.
- `service_binding_name` — Service binding name.
- `service_name` — Published service name (SERVICE_BINDING, an OData V2 binding).
- `service_version` — Published service version (SERVICE_BINDING, an OData V2 binding). Default 0001.
- `name` — Object name for handlers that require a generic `name` (behavior definition, metadata extension).
- `ddl_code` — Complete DDL source code of the table or structure.
- `implementation_code` — Behavior implementation methods source code. The main source of the behavior pool is written as CLASS.
- `test_class_source` — ABAP source of the local test classes of a unit test.
- `test_class_code` — Updated source for the local test class.
- `local_types_code` — Updated source for class local types.
- `definitions_code` — Updated source for class local definitions.
- `macros_code` — Updated source for class local macros.
- `binding_variant` — Service binding variant (service binding update).
- `desired_publication_state` — Target publication state (service binding update).
- `data_class` — Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.
- `size_category` — Size category, a digit from 0 to 9.
- `buffering` — Buffering; each field given replaces the stored one.
- `storage_type` — Storage type.
- `sharing_type` — Sharing type.
- `load_unit` — Load unit.
- `translation` — Translation value; the translation flags keep their stored values.
- `logging_enabled` — Whether changes to the table data are logged.
- `is_writable_by_amdp` — TABLE_SETTINGS on the cloud: true allows AMDP writes; activation then needs buffering N, logging off and no replacement object.
- `symbols` — The text symbols: the whole list; symbols left out are deleted.
- `selections` — The selection texts (programs and function groups): the whole list; texts left out are deleted.
- `headings` — The list header and four column headers (programs and function groups); a heading given empty or left out is deleted.

### HandlerUpdatePartial

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Updates part of a source object under the lock object_type names, by a unified diff relative to the part or to the whole source it lies in. Copy include, source_hash and include-relative first_line/last_line from the source-part read; for inactive use the last update's hash; reread on source_changed. A diff holds the bare code: the read's numbers are left out. Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header).

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — The type whose lock the write runs under. CLASS: a class or its local includes, under the lock of the class. FUNCTION_GROUP: an include of the group, under the lock of that include, locked as FUNCTION_INCLUDE. As the part was read.
- `object_name` (required) — ABAP object name, as the part was read.
- `function_group_name` — Enclosing function group of a function module; without it, the group the repository search names.
- `include` (required) — The include HandlerGetPartial gave the part in (its include): of a class its main source or a local include; of an interface, a program or a function module its own source; of an include the include; of a function group one of its includes. A program's include and a function module are written under their own type.
- `source_hash` (required) — The source_hash of the version the diff rests on: as HandlerGetPartial gave it, or as this tool gave it after a change not yet activated.
- `version` — The version the diff rests on: active (default), or inactive for one's own unactivated change.
- `edits` (required) — The edits to apply, at least one, each to its own place.
- `lock_handle` (required) — The handle of the lock held on the include's object: the class for any of its includes; the program, interface, include or function module for its own source; for an include of a function group the include, locked as FUNCTION_INCLUDE with its function_group_name.
- `transport_request` — Transport request number, not a task. Required for transportable packages.

### HandlerDelete

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Deletes a repository object of the type object_type names. Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header).

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — Object type. CDS_UNIT_TEST deletes the CDS view's global test class whole. MESSAGE_CLASS deletes its messages with it.
- `message_class_name` — Message class name (for a message, the class holding it).
- `msgno` — Message number, as SAP writes it, such as "001".
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `lock_handle` — The lock handle of the class, for a class include or a unit test: the include is written empty under it. The lock handle of the type group (TYPE_GROUP): it is deleted under it. The lock handle of the Adobe form (ADOBE_FORM): it is deleted under it.
- `package_name` — ABAP package name.
- `class_name` — ABAP class name.
- `program_name` — ABAP program name.
- `domain_name` — ABAP domain name.
- `function_module_name` — ABAP function module name.
- `function_group_name` — ABAP function group name.
- `ddl_name` — DDL source name (CDS view, AMDP table function, etc.).
- `transport_request` — Transport request id, sent with the deletion (or the include write).
- `table_name` — Table name.
- `structure_name` — Structure name.
- `data_element_name` — Data element name.
- `interface_name` — Interface name.
- `include_name` — Include name.
- `type_group_name` — Type group name, up to 5 characters.
- `adobe_form_name` — Adobe form name, up to 30 characters.
- `table_type_name` — Table type name.
- `service_definition_name` — Service definition name.
- `service_binding_name` — Service binding name.
- `behavior_definition_name` — Behavior definition name.
- `behavior_implementation_name` — Behavior implementation name.
- `metadata_extension_name` — Metadata extension name.

**On ABAP Cloud (`cloud`):** Deletes a repository object of the type object_type names. Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header).

**Parameters (`cloud`):**

- `object_type` (required) — Object type. CDS_UNIT_TEST deletes the CDS view's global test class whole. MESSAGE_CLASS deletes its messages with it.
- `message_class_name` — Message class name (for a message, the class holding it).
- `msgno` — Message number, as SAP writes it, such as "001".
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `lock_handle` — The lock handle of the class, for a class include or a unit test: the include is written empty under it. The lock handle of the type group (TYPE_GROUP): it is deleted under it. The lock handle of the Adobe form (ADOBE_FORM): it is deleted under it.
- `package_name` — ABAP package name.
- `class_name` — ABAP class name.
- `domain_name` — ABAP domain name.
- `function_module_name` — ABAP function module name.
- `function_group_name` — ABAP function group name.
- `ddl_name` — DDL source name (CDS view, AMDP table function, etc.).
- `transport_request` — Transport request id, sent with the deletion (or the include write).
- `table_name` — Table name.
- `structure_name` — Structure name.
- `data_element_name` — Data element name.
- `interface_name` — Interface name.
- `table_type_name` — Table type name.
- `service_definition_name` — Service definition name.
- `service_binding_name` — Service binding name.
- `behavior_definition_name` — Behavior definition name.
- `behavior_implementation_name` — Behavior implementation name.
- `metadata_extension_name` — Metadata extension name.

### HandlerActivate

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Activates a repository object of the type object_type names, another object by its ADT type, or several objects together.

**Available in:** cloud, onprem

**Parameters:**

- `object_type` — ABAP object type, in the single form.
- `object_name` — Object name (single form). A function module is named GROUP|MODULE, its function group first; or the module alone, with function_group_name or without it: then the group the repository search names.
- `function_group_name` — A function module's function group (single form, FUNCTION_MODULE).
- `object_adt_type` — ADT object type code of the object (single form).
- `parentName` — With object_adt_type (single form): The function group the object belongs to; its address is built from it. Required for a function include and a function module. A function module may leave it out: then the group the repository search names. With PROG/PX, the function group whose text elements are activated.
- `objects` — The objects activated together (list form).
- `preaudit` — Run pre-audit checks before activation.

### HandlerTransport

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Creates a workbench or customizing transport with its first task, of the type asked, creates a task of the type asked under an existing transport, owned by the SAP user named, adds an existing ABAP object to a transport task, so it travels with the task's transport, removes a named object from a transport task, at its position among the task's objects, moves objects from one transport task to another, each at its position in the task it leaves, sorts the objects of a transport task and merges its duplicates.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The write: create_request (a transport request with its first task), create_task (one more task under a request), add_object (record an existing object on a task), remove_object (take an object's entry off a task), move_objects (entries from one task to another), sort_and_compress (sort a task's entries and merge its duplicates).
- `description` — create_request: required. The new request's description.
- `transport_type` — create_request: The kind of request; a workbench request when omitted.
- `target_system` — create_request: The request's target system id.
- `owner` — create_request: The new request's owner, an SAP user id; the current user when omitted.
- `transport_number` — create_task, add_object, remove_object, move_objects, sort_and_compress: required. The number of the transport worked on: the request a new task goes under, never a task's; else the task that holds the entries.
- `target_user` — create_task: required. The new task's owner, an SAP user id; none is assumed.
- `task_type` — create_request, create_task: The task's type: S development/correction (when omitted), R repair, X unclassified, which takes no objects on premise.
- `object_type` — add_object, remove_object: required. The object-directory (TADIR) type of the entry, not an ADT type code.
- `position` — remove_object: required. The position of the object's entry in the task's object list, as HandlerGet with object_type TRANSPORT and the same transport_number lists it. SAP accepts a removal whose object and position match no entry and removes nothing: the task's objects read afterwards show the result.
- `pgmid` — add_object, remove_object: The program id; R3TR, a workbench object's, when omitted.
- `target_number` — move_objects: required. The number of the task the entries move to.
- `objects` — move_objects: required. The entries to move, at least one, each with object_name, object_type, position (in the task they leave) and an optional pgmid.
- `object_name` — add_object, remove_object: required. The exact name of the object.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

### HandlerLock

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Locks or unlocks a repository object of the type object_type names for editing. Over Streamable HTTP a lock is taken inside a long session, and a lock that gives a non-empty lock_handle gives the state_handle of that session: send it as the state_handle argument of every call under the lock, the lock itself included (or in the x-mcp-state-handle header). Over Streamable HTTP an unlock runs under the state_handle the lock gave: send it as the state_handle argument (or in the x-mcp-state-handle header).

**Available in:** cloud, onprem

**Parameters:**

- `object_type` (required) — Object type. A behavior implementation is locked by the lock of its class.
- `object_name` (required) — Object name. A function module is named GROUP|MODULE, its function group first, or alone: then the group the repository search names; a function include by the include alone, its function group in function_group_name.
- `action` — lock (default): lock the object for editing; unlock: release the lock lock_handle names.
- `lock_handle` — unlock: the lock handle the lock gave.
- `super_package` — PACKAGE: accepted for compatibility; the lock uses the package's name.
- `function_group_name` — FUNCTION_INCLUDE: the function group of the include. Required with it.

### HandlerUnitTestRun

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Runs the ABAP Unit tests of chosen test classes, of a repository object or of a package (DEVC), giving the run's id at once or the finished result of the test classes.

**Available in:** cloud, onprem

**Parameters:**

- `tests` — Test classes to run, each named by its global class and its local test class (exactly one of tests and target).
- `target` — What the run covers: an object (kind object, name, type) or a package (kind package, name, include_subpackages).
- `runner` — async (default): starts the run and returns its run_id, whose status and result are read by run_id; suited to long suites. sync (tests only): one request that runs every test class of each container_class and returns the finished result. A target run is async.
- `title` — Run title shown in ABAP Unit test logs; sent by the async runner.
- `context` — Run context label; sent by the async runner.
- `scope` — ABAP Unit test scope flags.
- `risk_level` — Allowed risk levels.
- `duration` — Allowed duration classes.

### HandlerProfile

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Runs an ABAP class (CLAS), runs an ABAP report (PROG), schedules an ABAP profiler trace for a later profiled run of a class (CLAS) or a report (PROG), with the parameters given.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The profiler work: run (a class or a report, under a scheduled trace or plain), schedule (a trace for a later profiled run).
- `target_type` — run: required. Run target kind.
- `class_name` — run: Class to run.
- `program_name` — run: Program to run.
- `profiler_id` — run: The profiler id of a scheduled trace. Given, the run goes under that trace; absent, the run is plain.
- `description` — schedule: Profiler trace description.
- `all_procedural_units` — schedule: Trace all procedural units.
- `all_misc_abap_statements` — schedule: Trace miscellaneous ABAP statements.
- `all_internal_table_events` — schedule: Trace internal table events.
- `all_dynpro_events` — schedule: Trace dynpro events.
- `aggregate` — schedule: Aggregate profiling data.
- `explicit_on_off` — schedule: Use explicit on/off trace sections.
- `with_rfc_tracing` — schedule: Enable RFC tracing.
- `all_system_kernel_events` — schedule: Trace system kernel events.
- `sql_trace` — schedule: Enable SQL trace.
- `all_db_events` — schedule: Trace all DB events.
- `max_size_for_trace_file` — schedule: Maximum trace file size.
- `amdp_trace` — schedule: Enable AMDP tracing.
- `max_time_for_tracing` — schedule: Maximum tracing time.
- `background` — run: Default false: the result comes in the call, however long it takes. true: the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard removes it. A started run cannot be stopped. Over Streamable HTTP, true needs the state_handle of a long session.

**On ABAP Cloud (`cloud`):** Runs an ABAP class (CLAS), schedules an ABAP profiler trace for a later profiled run of a class (CLAS) or a report (PROG), with the parameters given.

**Parameters (`cloud`):**

- `action` (required) — The profiler work: run (a class, under a scheduled trace or plain), schedule (a trace for a later profiled run).
- `target_type` — run: required. Run target kind.
- `class_name` — run: Class to run.
- `profiler_id` — run: The profiler id of a scheduled trace. Given, the run goes under that trace; absent, the run is plain.
- `description` — schedule: Profiler trace description.
- `all_procedural_units` — schedule: Trace all procedural units.
- `all_misc_abap_statements` — schedule: Trace miscellaneous ABAP statements.
- `all_internal_table_events` — schedule: Trace internal table events.
- `all_dynpro_events` — schedule: Trace dynpro events.
- `aggregate` — schedule: Aggregate profiling data.
- `explicit_on_off` — schedule: Use explicit on/off trace sections.
- `with_rfc_tracing` — schedule: Enable RFC tracing.
- `all_system_kernel_events` — schedule: Trace system kernel events.
- `sql_trace` — schedule: Enable SQL trace.
- `all_db_events` — schedule: Trace all DB events.
- `max_size_for_trace_file` — schedule: Maximum trace file size.
- `amdp_trace` — schedule: Enable AMDP tracing.
- `max_time_for_tracing` — schedule: Maximum tracing time.
- `background` — run: Default false: the result comes in the call, however long it takes. true: the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard removes it. A started run cannot be stopped. Over Streamable HTTP, true needs the state_handle of a long session.

### HandlerDebug

**Half:** debugger tools of `@mcp-abap-adt/compact` (both sets)

**Description:** [debug] Checks whether another debugger holds this identity's debugging, listens for an ABAP debuggee, stops the ABAP listener, attaches an ABAP debuggee, detaches the debugger from the debuggee, terminates the ABAP debuggee, terminates the debugger, sets the debugger settings, starts an AMDP debug session, gets the AMDP session's events, stops the AMDP debug session, deletes an AMDP debuggee, ends the debug state, steps into the call where the debuggee stands, steps over a statement, steps out of the current call, continues the debuggee to its next break, runs to a source position, jumps to a source position, sets the stack frame whose variables are read, sets the ABAP breakpoints of this debugging identity, syncs the ABAP or AMDP breakpoints, lists the ABAP breakpoints placed, deletes an ABAP breakpoint, creates a watchpoint on a variable, lists the watchpoints, deletes a watchpoint, gets the debuggee's call stack, gets variables by name, gets a variable's members, gets the debuggee's memory sizes, creates a memory snapshot, sets a variable's value, gets an AMDP table variable's records, begins recording the debugger calls at a stopped debuggee, ends the recording and sends the recorded debugger calls together, reads each recorded debugger call's outcome by its number. Over Streamable HTTP it runs inside a long session, and the state_handle it gives (the state_handle of that session) goes with every later call: send it as the state_handle argument of every call (or in the x-mcp-state-handle header).

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The one request: abap check_listener, listen, stop_listener, attach, detach_debugger, terminate_debuggee, terminate_debugger, set_debugger_settings, step_into, step_return, step_run_to_line, step_jump_to_line, set_stack_position, set_breakpoints, list_breakpoints, delete_breakpoint, create_watchpoint, list_watchpoints, delete_watchpoint, get_stack, get_variables, get_child_variables, get_memory_sizes, create_memory_snapshot, set_variable_value; amdp start, get_events, stop, delete_debuggee, get_data_preview; either kind end, step_over, step_continue, sync_breakpoints; the debugger batch, while the debuggee is held batch_begin, batch_end, batch_answers.
- `kind` — check_listener, listen, stop_listener, attach, detach_debugger, terminate_debuggee, terminate_debugger, set_debugger_settings, start, get_events, stop, delete_debuggee, step_into, step_over, step_return, step_continue, step_run_to_line, step_jump_to_line, set_stack_position, set_breakpoints, sync_breakpoints, list_breakpoints, delete_breakpoint, create_watchpoint, list_watchpoints, delete_watchpoint, get_stack, get_variables, get_child_variables, get_memory_sizes, create_memory_snapshot, set_variable_value, get_data_preview: required. end: optional. abap works with the ABAP debugger; amdp with the AMDP debugger of SQLScript methods.
- `request_user` — check_listener, listen, stop_listener, attach, set_breakpoints, sync_breakpoints, delete_breakpoint: abap, user mode: the SAP user whose requests the breakpoints and the listener catch; the connected SAP user when omitted. The first abap call of a debug state fixes it.
- `debugging_mode` — check_listener, listen, stop_listener, attach, set_breakpoints, sync_breakpoints, delete_breakpoint: abap: user (when omitted) catches every request of the request user; terminal catches the requests that carry this debug state's terminal_id and ide_id. The first abap call of a debug state fixes it.
- `hold_seconds` — listen: required. How long SAP holds the listen, in seconds; SAP answers at a catch or when the hold ends. Start the code to catch by a call of its own while the listen holds.
- `take_over` — listen, start: true displaces what another holds: a debugger listening for the same user, or an AMDP session of this user left behind; false, or omitted, answers SAP's refusal.
- `debuggee_id` — attach, delete_debuggee, get_data_preview: required. step_over, step_continue: optional. The debuggee: the debuggee_id of an ABAP catch, or the debuggee id of an AMDP break event.
- `server` — attach: The debuggee's application server, as the ABAP catch named it.
- `settings` — set_debugger_settings: required. The debugger settings sent; a field left out keeps its value.
- `line` — step_run_to_line, step_jump_to_line: required. The line in the object source.
- `position` — set_stack_position: required. The frame's position in the stack.
- `breakpoints` — set_breakpoints, sync_breakpoints: required. abap: a line (object_type, object_name and line), an exception class, an ABAP statement or a message; a line breakpoint may carry a condition. amdp: object_name (the class) and line of each; an empty list clears them.
- `sync_scope` — sync_breakpoints: abap: full replaces every breakpoint of the set; partial replaces those of the objects in sync_objects and takes line breakpoints.
- `sync_objects` — sync_breakpoints: abap, sync_scope partial: the ADT URIs of the objects whose breakpoints are replaced.
- `breakpoint_id` — delete_breakpoint: required. The id SAP gave the breakpoint.
- `variable_name` — create_watchpoint, set_variable_value, get_data_preview: required. The variable: the one watched, the one set, or the AMDP table variable read.
- `condition` — create_watchpoint: The ABAP condition the watchpoint stops on.
- `watchpoint_id` — delete_watchpoint: required. The id SAP gave the watchpoint.
- `names` — get_variables: required. The variables read, at least one.
- `parents` — get_child_variables: The ids whose members are read; @ROOT, the scopes, when omitted.
- `value` — set_variable_value: required. The new value.
- `query` — get_data_preview: A SELECT over the table variable; every column when omitted.
- `row_number` — get_data_preview: required. How many rows SAP answers, at least 1; SAP requires it.
- `number` — batch_answers: One batch number to read, at least 1.
- `numbers` — batch_answers: Several batch numbers to read, each at least 1, answered in the order given.
- `state_handle` — detach_debugger, terminate_debuggee, terminate_debugger, set_debugger_settings, get_events, stop, delete_debuggee, end, step_into, step_over, step_return, step_continue, step_run_to_line, step_jump_to_line, set_stack_position, list_breakpoints, delete_breakpoint, create_watchpoint, list_watchpoints, delete_watchpoint, get_stack, get_variables, get_child_variables, get_memory_sizes, create_memory_snapshot, set_variable_value, get_data_preview, batch_begin, batch_end, batch_answers: required. check_listener, listen, stop_listener, attach, start, set_breakpoints, sync_breakpoints: optional. The handle of this server's state. check_listener, listen, stop_listener, attach, set_breakpoints, sync_breakpoints, start answer it when it is omitted; over Streamable HTTP HandlerSession open answers the same handle. Every other action takes it.
- `detail` — check_listener, listen, stop_listener, attach, detach_debugger, terminate_debuggee, terminate_debugger, set_debugger_settings, start, get_events, stop, delete_debuggee, end, step_into, step_over, step_return, step_continue, step_run_to_line, step_jump_to_line, set_stack_position, set_breakpoints, sync_breakpoints, list_breakpoints, delete_breakpoint, create_watchpoint, list_watchpoints, delete_watchpoint, get_stack, get_variables, get_child_variables, get_memory_sizes, create_memory_snapshot, set_variable_value, get_data_preview: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `object_type` — step_run_to_line, step_jump_to_line: required. The object's type.
- `object_name` — step_run_to_line, step_jump_to_line: required. The exact name of the object.
- `include` — step_run_to_line, step_jump_to_line: A class's local include; the main source when omitted.
- `parent_name` — step_run_to_line, step_jump_to_line: The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.

### HandlerScript

**Half:** script runs and background runs of `@mcp-abap-adt/lib` (both sets)

**Description:** Runs JavaScript programs in QuickJS with access to the session's MCP tools, in parallel, until each has ended, stops one of this session's script runs by its handle, reads one of this session's script runs by its handle, with its state and result, lists this session's script runs, reads one of this session's background runs by its run_handle, with the answer of one that has ended, lists this session's background runs, running, finished and cancelled, discards one of this session's background runs by its run_handle: a running read is cancelled and its session logged off, the answer of one that has ended deleted. In the program, mcp.call(name, args) calls a tool and resolves to its result. The session-bound tools (long and leftover sessions, the debugger batch), the background-run tools and the script tools stay outside the program; it may start a script and wait for it, down to the server's nesting depth. Where the resource tools are available, a program that may run again is better saved once as a script and run by its uri as script_uri than sent again through the context; args carry what changes between runs. A call that waits ends with the run. The client's per-tool time limit bounds that wait, and a call cut by it stops its run; work larger than that limit is split into runs (by root, package or objects) that each fit. A result above the server's size limit comes as data_stored (the uris of session resources, plus its summary when the script answered one); where storing fails it comes whole, with a warning.

**Available in:** all

**Parameters:**

- `action` (required) — The operation, required: run: runs the programs of runs; stop: stops one of the script runs by its handle, or discards one that ended; get: reads one of the script runs by its handle; list: lists this session's script runs; run_get: reads one of the background runs by its run_handle; run_list: lists this session's background runs; run_discard: discards one of the background runs by its run_handle.
- `runs` — run: required. The programs to run, at least one, each with script or script_uri and args; they run in parallel, in a script one after another; the answer gives their runs in this order under runs, one program's run in the same form.
- `wait` — run: Absent or true: the call waits and answers once every run ended, each as it ended (its state, result or error, calls and log); the client's per-tool time limit bounds that wait, and a call cut by it stops its runs. false: the call answers as soon as the runs started, each with its handle; they go on, and each is read by its handle. Not in a script's own call.
- `handle` — stop, get: required. The handle answered when the script started with wait false.
- `run_handle` — run_get, run_discard: required. The run_handle a long call answered when it started in the background.

### HandlerSession

**Half:** `HandlerSession` of `@mcp-abap-adt/lib`, as the stdio binaries serve it (the leftover sessions, in both sets); `-compact-http` serves its long session instead

**Description:** Lists the SAP sessions of this server's destination that an ended server process left behind, which may still hold locks, logs off a leftover SAP session by its handle, releasing every lock it holds and deleting its record. Each session's logoff is written-unanswered when its ended process wrote the logoff before SAP's answer arrived, so SAP has very probably ended it, and unwritten otherwise.

**Available in:** all

**Parameters:**

- `action` (required) — leftover_list: list the SAP sessions an ended server process left behind. leftover_logoff: log off the leftover session the handle names.
- `handle` — leftover_logoff: required. The handle of a leftover session, as the list answers it.

### HandlerBatch

**Half:** batch mode of `@mcp-abap-adt/lib`, in every compact binary

**Description:** [read-only] Begins recording the calls of the tools that allow it, ends the recording and sends the recorded calls to SAP together, reads each recorded call's answer by its number. In batch mode a call that can be recorded is answered by a number, its answer read after the batch ends; any other call is refused. Over Streamable HTTP it runs inside a long session, and the state_handle it gives (the state_handle of that session) goes with every later call: send it as the state_handle argument of every call (or in the x-mcp-state-handle header).

**Available in:** all

**Parameters:**

- `action` (required) — begin: switch into batch mode; end: send the recorded calls and leave batch mode; answers: read the last batch's answers by number (with number or numbers).
- `number` — answers only: one batch number to read (an integer of at least 1); give this or numbers, not both.
- `numbers` — answers only: several batch numbers to read, answered in the order given; give this or number, not both.

### HandlerAbapGit

**Half:** abapGit tools of `@mcp-abap-adt/lib` (`HandlerAbapGit` in every compact binary: its reads under `--set ro`, every action under `--set rw`), always listed; a call on a system whose discovery does not list abapGit is refused `abapgit_not_served`

**Description:** Reads the linked abapGit repositories, checks a remote repository, reads a repository's staging, checks a repository's connection to its remote, reads a repository file, links a package (DEVC) to a remote repository, unlinks a repository from its package (DEVC), pulls a repository, pushes a commit to a remote branch, switches a repository's branch.

**Available in:** all

**Parameters:**

- `action` (required) — The operation, required: repos (the linked repositories), external_repo (what a remote repository offers), staging (what changed), checks (the repository's connection to its remote), file (one file of the repository), link (link a package to a remote repository), unlink (end a repository's binding to its package), pull (import the remote branch), push (commit and push chosen objects), switch_branch (switch or create the repository's branch).
- `repository_key` — staging, checks, file, unlink, pull, push, switch_branch: required. repos: optional. The key of a linked repository, as the repository list answers it; where it is optional, only the repository with this key is listed.
- `package_name` — link: required. repos: optional. The ABAP package the repository is linked to, or that the call links; where it is optional, only the repository linked to this package is listed.
- `url` — external_repo, link: required. The remote repository URL over HTTPS, without a user, a password, a query or a fragment.
- `branch` — link, switch_branch: required. The branch, as the check of the remote repository lists it (for example refs/heads/main).
- `filename` — file: required. The name, as the read of staged changes lists it (for example zcl_demo.clas.abap).
- `version` — file: required. Which version of the file: local (the system's) or remote (the remote branch's).
- `transport_request` — link, pull: The transport request that records the objects written.
- `objects` — push: required. The objects and files to commit, each as the read of staged changes with detail medium answers it.
- `comment` — push: required. The commit message.
- `author` — push: required. The commit author: name and email (the read of staged changes answers this system's proposal).
- `committer` — push: required. The committer: name and email (the read of staged changes answers this system's proposal).
- `create` — switch_branch: required. true creates the branch in the remote when it does not exist; false switches to an existing branch only.
- `detail` — repos, external_repo, staging: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.
- `background` — link, pull, push: Default false: the result comes in the call, however long it takes. true: the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard removes it. A started run cannot be stopped. Over Streamable HTTP, true needs the state_handle of a long session.

**On ABAP Cloud (`cloud`):** Reads the linked abapGit repositories, checks a remote repository, reads what an import would change, reads a repository's staging, checks a repository's connection to its remote, reads a repository file, reads a run's error log, reads a remote branch's information, links a package (DEVC) to a remote repository, unlinks a repository from its package (DEVC), pulls a repository, pushes a commit to a remote branch.

**Parameters (`cloud`):**

- `action` (required) — The operation, required: repos (the linked repositories), external_repo (what a remote repository offers), modified_objects (what an import would change), staging (what changed), checks (the repository's connection to its remote), file (one file of the repository), error_log (a run's log), branch_info (one remote branch for a package, SAP links and unlinks to answer it), link (link a package to a remote repository), unlink (end a repository's binding to its package), pull (import the remote branch), push (commit and push chosen objects).
- `repository_key` — modified_objects, staging, checks, file, error_log, unlink, pull, push: required. repos: optional. The key of a linked repository, as the repository list answers it; where it is optional, only the repository with this key is listed.
- `package_name` — branch_info, link: required. repos: optional. The ABAP package the repository is linked to, or that the call links; where it is optional, only the repository linked to this package is listed.
- `url` — external_repo, branch_info, link: required. The remote repository URL over HTTPS, without a user, a password, a query or a fragment.
- `branch` — branch_info, link: required. The branch, as the check of the remote repository lists it (for example refs/heads/main).
- `filename` — file: required. The name, as the read of staged changes lists it (for example zcl_demo.clas.abap).
- `version` — file: required. Which version of the file: local (the system's) or remote (the remote branch's).
- `app_log_key` — error_log: required. The run log key the repository list answers for the repository's last run.
- `transport_request` — link, pull: The transport request that records the objects written.
- `folder_logic` — link: How the repository's folders map to subpackages; omitted, SAP's default.
- `overwrite` — pull: The objects the list of modified objects holds, to overwrite with their remote version, each once, by type and name; a name the list holds under two types is refused, within one list or across both: SAP matches by name within each list, so a collision inside one list could take an object not named. SAP selects by name when its job runs, against the list as it stands then: of the objects outside the selection, the remote-only adds and updates are imported, and every other one (changes in the system, remote deletions, objects of other packages) keeps its system state; SAP leaves a package warning with action 5 (delete and re-create) out of every import. Without it the job takes every other listed object.
- `objects` — push: required. The objects and files to commit, each as the read of staged changes with detail medium answers it.
- `comment` — push: required. The commit message.
- `author` — push: required. The commit author: name and email (the read of staged changes answers this system's proposal).
- `committer` — push: required. The committer: name and email (the read of staged changes answers this system's proposal).
- `detail` — repos, external_repo, modified_objects, staging, error_log, branch_info: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.

## Streamable HTTP Binaries

`mcp-abap-adt-compact-http` (Streamable HTTP) serves the tools of `mcp-abap-adt-compact` without `HandlerSession.leftover_list`, `HandlerSession.leftover_logoff`, which are stdio's only, and beside them:

- **The `state_handle` argument.** Every tool it serves declares one more, optional argument, `state_handle` (string): "The state_handle HandlerSession open answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused." A tool whose own schema declares `state_handle` (the debugger tools) keeps its own declaration, required where it is required. No stdio binary declares it; the parameters listed per tool above are the stdio ones, without it.
- **The long session:** `HandlerSession`, served by no stdio binary in this form. Its parameters below are the ones this binary registers, `state_handle` included.

### HandlerSession (Streamable HTTP)

**Description:** [read-only] Opens a long session on this server, closes a long session.

**Parameters:**

- `action` (required) — open: open a long session and answer its state_handle. close: close the long session the state_handle names (its script runs stopped); refused while it holds a lock, which is released first.
- `state_handle` — The state_handle HandlerSession open answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused.


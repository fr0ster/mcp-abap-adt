# Compact Tools — MCP ABAP ADT

Generated from the built packages, not from source text: these are the tool
definitions a client receives.

- Tools: 14
- Read-only half: `@mcp-abap-adt/compact-readonly-entries`
- Modifying half: `@mcp-abap-adt/compact-modify`
- Debugger verbs: `@mcp-abap-adt/compact`, served under `--set ro` and `--set rw` alike
- `HandlerSession`: `@mcp-abap-adt/lib`, in every compact binary with its transport's actions: on stdio (`mcp-abap-adt-compact`) `leftover_list` and `leftover_logoff`, the leftover sessions, in both sets; on `-compact-http` `open` and `close`, the long session
- `HandlerScript`: `@mcp-abap-adt/lib`, in every compact binary: its `run`, `stop`, `get` and `list` run and follow script runs where the host gave an owner of them, and its `run_get`, `run_list` and `run_discard` read the long reads called with `background: true` (without it a long read answers its result in the call), and a `HandlerRun` `run` called with `background: true`
- Batch mode: `HandlerBatch` of `@mcp-abap-adt/lib`, in every compact binary, on every transport. Every other tool's description, as the server lists it, ends with one sentence saying how a call of it behaves in batch mode: recordable, recordable for the arguments it names, or run outside batch mode; the descriptions on this page are the tools' own, without it ([Batch Mode](https://github.com/fr0ster/mcp-abap-adt/blob/main/docs/user-guide/BATCH_MODE.md))
- Command: `mcp-abap-adt-compact` (`@mcp-abap-adt/compact`) with `--set rw` serves every tool under Tools; with `--set ro` (the default) those that change no development object: the read-only half, the runs (`HandlerRun`: `run`, `schedule`, `unit_run` and `atc_run`), the debugger, `HandlerBatch`, `HandlerScript` and `HandlerSession` (its `leftover_list` and `leftover_logoff`). The profile `full` shows the model all of them, `tiny` (the default) its scripts. `mcp-abap-adt-compact-http` serves the same without the leftover-session actions, with what [Streamable HTTP Binaries](#streamable-http-binaries) adds

## How it works

One tool per OPERATION, with the object in `object_type`: `HandlerWrite` `create` with
`object_type: "CLASS"` rather than a `CreateClass` tool. 14 schemas instead of
the object-oriented surface's hundreds, for a host that cannot select tools
per request.

## Tools

### HandlerRead

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Reads a repository object of the type object_type names, or the part of it asked, reads the active enhancement bindings of a repository object, reads whether a repository object holds an unactivated change, and whose, reads the outline of a source object, or chosen elements of it, reads an object's historical versions, one of them, or the difference of two, reads a repository object's tree, lists the ABAP profiler traces recorded in the system, reads or analyzes a view of a profiler trace. Runs on an ABAP session of its own; its result comes in the call. With background true the call gives a run_handle at once, and the result is read later under it.

**Available in:** cloud, onprem

**Parameters:**

- `object_type` — The object's type. SERVICE_BINDING reads the binding definition, metadata and URLs, not source code.
- `object_name` — For a message, its number; for an application log, the log number; for a transport, the request or task number; for a SAPscript text, the text name or a pattern with *; for a program variant, the variant or a pattern with *; for a runtime profile, the trace id or URI the traces part lists. The exact name of the object.
- `part` — The part of the object to read; each type answers the parts it has, and a part outside them is answered with the list of its parts. Absent: the object itself, its source, or its metadata for a type with no source.
- `parent_name` — The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.
- `include` — source, size: A class's local include; the main source when omitted.
- `version` — source, metadata, urls, fields, layout, schema, size, main_programs, draft, outline, elements: "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `background` — Default false: the result comes in the call, however long it takes. true: the read goes on in the background and the call answers a run_handle at once; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.
- `object_adt_type` — object_structure: ADT type code of the object whose repository tree is read.
- `objects` — enhancements: Enhancement hosts, read instead of one object.
- `include_nested` — enhancements: Also read nested program or function group includes. Those of function modules are left out: read each by the name of its include: L, the name of the group, U and the number of the module.
- `max_includes` — enhancements: With include_nested true, the number of nested includes to read. Use 0 to read none.
- `detailed` — enhancements: Select full detail when detail is omitted.
- `parts` — The text elements parts to read: symbols, selections, headings; a class has symbols only. Default: every part of the object. A program's text elements are read in its original language.
- `text_object` — Text object (TDOBJECT) of a long text, such as VBBK; the other text types set their own.
- `text_id` — Text ID (TDID): DEF a form's definition, TXT its texts, ST a standard text. Not given: every ID.
- `text_language` — SAP's one-character language key (TDSPRAS) as stored. Not given: every language.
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
- `variant_language` — SAP's one-character language key of the variant texts (VARIT). Not given: no texts.
- `variant_values` — Default true: each variant with its values. false: the headers alone.
- `response_format` — Response format for SERVICE_BINDING reads.
- `start_line` — source, elements: First line to read, from 1. With targets, and with read of a method body, counted from the element (1 its first line, as a short dump and the debugger count a method's lines); with any other read the include line, as list gives it; for the source, its line. Without it, from the first line.
- `end_line` — source, elements: Last line to read, included, in the numbering start_line uses. Without it, to the last line.
- `outline_view` — outline: Outline view. Without a filter or page size, defaults to kinds (counts by type and include). With a filter or page size, defaults to index (element names and source addresses or refs where available). Parts includes element interfaces.
- `element_types` — outline: Index or parts view: keep these ADT element types.
- `element_name` — outline: Index or parts view: exact element name or a * mask, case ignored.
- `element_parent` — outline: Index or parts view: keep children of this enclosing element name, case ignored.
- `source_of` — outline: Parts view: ADT element types whose source comes with the elements.
- `limit` — outline, hitlist, statements, db_accesses: Index view: A trace view in mode raw: the items cut to this many. The most items to answer, from offset.
- `offset` — outline, hitlist, statements, db_accesses: Index view, with limit: use next_offset from the previous page with the same filters. A trace view in mode raw, with limit: next_offset of a page is the next page's offset with the same filters. The items to skip before the first answered, from 0.
- `mode` — hitlist, statements, db_accesses: "raw" returns the parsed trace view as it is (default); entry_name, limit and offset cut its items. "analyze" returns a compact summary instead — totals plus the top-ranked entries; top counts its entries, absent every row, ranked.
- `top` — hitlist, statements, db_accesses: The most entries to answer, ranked first.
- `with_system_events` — hitlist, statements, db_accesses: Include system events in the view.
- `entry_id` — hitlist, statements, db_accesses: Mode raw: one statement or database access, by its id.
- `with_details` — hitlist, statements, db_accesses: Mode raw: include the detailed payload.
- `auto_drill_down_threshold` — hitlist, statements, db_accesses: Mode raw: the auto drill-down threshold.
- `entry_name` — hitlist, statements, db_accesses: Mode "raw": keep the items whose name holds this text, case ignored: a hit list item by its description and its calling and called programs, a statement by its text and its calling program, a database access by its table and its SQL.
- `targets` — elements: Element addresses, each the element's ADT type and name as the outline gives them, or outline refs (copy refs verbatim); omit targets to browse the outline, omit view, filters and pagination with targets, and select one target for a range.
- `read` — elements: One unit by name instead of targets: CLASS_DEFINITION of a CLASS; METHOD_DEFINITION of a CLASS; METHOD_BODY of a CLASS; MAIN_PROGRAM of a PROGRAM; EVENT_BODY of a PROGRAM or its include; FORM_BODY of a PROGRAM or its include; FUNCTION_MODULE_SIGNATURE of a FUNCTION_MODULE or its group with name the module; FUNCTION_MODULE_BODY of a FUNCTION_MODULE or its group with name the module. With it start_line and end_line count a method body from its METHOD statement as 1, any other unit by its include's lines, as list gives them.
- `unit_name` — elements: With a read that names its unit (a method, an event, a form, a function module): the unit's name (a function module read of a FUNCTION_MODULE: its object_name, the same name optional here).
- `occurrence` — elements: With an event read: which block of a repeated event name in its include, from 1, as list gives it.
- `program_include` — elements: With an event read: the include list names the event under, for a name found in several includes. An include by its name inside the program or function group; the object's own source when omitted.
- `local_class` — elements: With a method read: the local or test class the method belongs to, as list names it; omit for the class's own methods.
- `list` — elements: Unit names with their include and first and last line: METHODS of a CLASS; EVENTS of a PROGRAM or its include; FORMS of a PROGRAM or its include.
- `version_id` — version_source: Version number from the object's version history, leading zeros optional.
- `version_id_from` — version_diff: Number of the old version from the object's version history, leading zeros optional.
- `version_id_to` — version_diff: Number of the new version from the object's version history, leading zeros optional.

**On ABAP Cloud (`cloud`):** [read-only] Reads a repository object of the type object_type names, or the part of it asked, reads the active enhancement bindings of a repository object, reads whether a repository object holds an unactivated change, and whose, reads the outline of a source object, or chosen elements of it, reads an object's historical versions, one of them, or the difference of two, reads a repository object's tree, lists the ABAP profiler traces recorded in the system, reads or analyzes a view of a profiler trace. Runs on an ABAP session of its own; its result comes in the call. With background true the call gives a run_handle at once, and the result is read later under it.

**Parameters (`cloud`):**

- `object_type` — The object's type. SERVICE_BINDING reads the binding definition, metadata and URLs, not source code.
- `object_name` — For a message, its number; for an application log, the log number; for a transport, the request or task number; for a SAPscript text, the text name or a pattern with *; for a program variant, the variant or a pattern with *; for a runtime profile, the trace id or URI the traces part lists. The exact name of the object.
- `part` — The part of the object to read; each type answers the parts it has, and a part outside them is answered with the list of its parts. Absent: the object itself, its source, or its metadata for a type with no source.
- `parent_name` — The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.
- `include` — source, size: A class's local include; the main source when omitted.
- `version` — source, metadata, urls, fields, size, main_programs, draft, outline, elements: "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `background` — Default false: the result comes in the call, however long it takes. true: the read goes on in the background and the call answers a run_handle at once; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.
- `object_adt_type` — object_structure: ADT type code of the object whose repository tree is read.
- `objects` — enhancements: Enhancement hosts, read instead of one object.
- `include_nested` — enhancements: Also read nested program or function group includes. Those of function modules are left out: read each by the name of its include: L, the name of the group, U and the number of the module.
- `max_includes` — enhancements: With include_nested true, the number of nested includes to read. Use 0 to read none.
- `detailed` — enhancements: Select full detail when detail is omitted.
- `parts` — The text elements parts to read: symbols, selections, headings; a class has symbols only. Default: every part of the object. A program's text elements are read in its original language.
- `text_object` — Text object (TDOBJECT) of a long text, such as VBBK; the other text types set their own.
- `text_id` — Text ID (TDID): DEF a form's definition, TXT its texts, ST a standard text. Not given: every ID.
- `text_language` — SAP's one-character language key (TDSPRAS) as stored. Not given: every language.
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
- `variant_language` — SAP's one-character language key of the variant texts (VARIT). Not given: no texts.
- `variant_values` — Default true: each variant with its values. false: the headers alone.
- `response_format` — Response format for SERVICE_BINDING reads.
- `start_line` — source, elements: First line to read, from 1. With targets, and with read of a method body, counted from the element (1 its first line, as a short dump and the debugger count a method's lines); with any other read the include line, as list gives it; for the source, its line. Without it, from the first line.
- `end_line` — source, elements: Last line to read, included, in the numbering start_line uses. Without it, to the last line.
- `outline_view` — outline: Outline view. Without a filter or page size, defaults to kinds (counts by type and include). With a filter or page size, defaults to index (element names and source addresses or refs where available). Parts includes element interfaces.
- `element_types` — outline: Index or parts view: keep these ADT element types.
- `element_name` — outline: Index or parts view: exact element name or a * mask, case ignored.
- `element_parent` — outline: Index or parts view: keep children of this enclosing element name, case ignored.
- `source_of` — outline: Parts view: ADT element types whose source comes with the elements.
- `limit` — outline, hitlist, statements, db_accesses: Index view: A trace view in mode raw: the items cut to this many. The most items to answer, from offset.
- `offset` — outline, hitlist, statements, db_accesses: Index view, with limit: use next_offset from the previous page with the same filters. A trace view in mode raw, with limit: next_offset of a page is the next page's offset with the same filters. The items to skip before the first answered, from 0.
- `mode` — hitlist, statements, db_accesses: "raw" returns the parsed trace view as it is (default); entry_name, limit and offset cut its items. "analyze" returns a compact summary instead — totals plus the top-ranked entries; top counts its entries, absent every row, ranked.
- `top` — hitlist, statements, db_accesses: The most entries to answer, ranked first.
- `with_system_events` — hitlist, statements, db_accesses: Include system events in the view.
- `entry_id` — hitlist, statements, db_accesses: Mode raw: one statement or database access, by its id.
- `with_details` — hitlist, statements, db_accesses: Mode raw: include the detailed payload.
- `auto_drill_down_threshold` — hitlist, statements, db_accesses: Mode raw: the auto drill-down threshold.
- `entry_name` — hitlist, statements, db_accesses: Mode "raw": keep the items whose name holds this text, case ignored: a hit list item by its description and its calling and called programs, a statement by its text and its calling program, a database access by its table and its SQL.
- `targets` — elements: Element addresses, each the element's ADT type and name as the outline gives them, or outline refs (copy refs verbatim); omit targets to browse the outline, omit view, filters and pagination with targets, and select one target for a range.
- `read` — elements: One unit by name instead of targets: CLASS_DEFINITION of a CLASS; METHOD_DEFINITION of a CLASS; METHOD_BODY of a CLASS; MAIN_PROGRAM of a PROGRAM; EVENT_BODY of a PROGRAM or its include; FORM_BODY of a PROGRAM or its include; FUNCTION_MODULE_SIGNATURE of a FUNCTION_MODULE or its group with name the module; FUNCTION_MODULE_BODY of a FUNCTION_MODULE or its group with name the module. With it start_line and end_line count a method body from its METHOD statement as 1, any other unit by its include's lines, as list gives them.
- `unit_name` — elements: With a read that names its unit (a method, an event, a form, a function module): the unit's name (a function module read of a FUNCTION_MODULE: its object_name, the same name optional here).
- `occurrence` — elements: With an event read: which block of a repeated event name in its include, from 1, as list gives it.
- `program_include` — elements: With an event read: the include list names the event under, for a name found in several includes. An include by its name inside the program or function group; the object's own source when omitted.
- `local_class` — elements: With a method read: the local or test class the method belongs to, as list names it; omit for the class's own methods.
- `list` — elements: Unit names with their include and first and last line: METHODS of a CLASS; EVENTS of a PROGRAM or its include; FORMS of a PROGRAM or its include.
- `version_id` — version_source: Version number from the object's version history, leading zeros optional.
- `version_id_from` — version_diff: Number of the old version from the object's version history, leading zeros optional.
- `version_id_to` — version_diff: Number of the new version from the object's version history, leading zeros optional.

### HandlerSearch

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Searches ABAP source for text in the objects named, a program with its includes, or in packages when its object is unknown, finds repository objects by name, finds where a repository object is used, reads a package with its subpackages and their objects, reads a user's transports, reads the ABAP keyword documentation, reads the system's inactive objects, reads the ADT repository type codes, describes repository objects by their known names, finds the DDIC structures nested in or appended to a structure, reads a type whose DDIC kind is unknown, lists every object inside a composite object, browses the repository by facets for a name pattern. Runs on an ABAP session of its own; its result comes in the call. With background true the call gives a run_handle at once, and the result is read later under it. The source search reads every source of the packages it is given, seconds per package and longer for a wide mask such as /FTI/*; where-used, an object's outline or a read of a known object come first.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The search or read: search_source (ABAP source text, query its substring, in the objects named, a program with its includes, or in packages when its location is unknown), search_object (objects by name, query the name or a mask such as 'MARA*'; absent max_results, SAP gives at most 200), where_used (the objects that use an object: object_type and object_name, a function module or a message with parent_name its function group or message class; a use by a name held in a variable is not listed), package_tree (a package with its subpackages and their objects), transports (a user's transport requests), keyword_documentation (the ABAP keyword documentation: query a word or phrase, or topic; give one of them), inactive_objects (the system's inactive objects), adt_types (the ADT repository type codes), describe (repository objects by their known names, each with its type when known), structures (the DDIC structures nested in or appended to a structure), type_info (a type name when its DDIC kind is unknown), object_list (every object inside a program, class, function group or other composite object other than a package: object_type and object_name, or objects), browse (the virtual folders that group repository objects by package, group, type and other facets, for a name pattern).
- `object_type` — search_object, where_used, object_list: The object's type, in the system's vocabulary: a name of the system's object types list or an ADT type code, either case, or a name standing for a code, written in lower case: view is a CDS view (DDLS), dbview a dictionary view (VIEW). A value in upper case is a name or a code first, so VIEW is the dictionary views; it is a name only when it is neither. search_object: a logical database's program (SAPDB<ldb>) is filed as LDBA, not PROG: search it with LDBA or untyped. where_used takes an ADT type code of the where-used scope (either case), or a name standing for one; a main type, the part of a code before its slash, stands for its code when exactly one code of the scope has it.
- `or_queries` — search_source: More substrings to look for in the same search: a line matches when it holds query or any of them.
- `regex` — search_source: Read query and or_queries as regular expressions, matched within one line in either case: a part of a name finds every name that holds it (A|B, CALL FUNCTION '[^']*A). Lookaround, back references and repeats of a group that varies are refused.
- `query2` — search_source: A second substring: when set, a matching line must hold it too.
- `lines_before` — search_source: How many source lines to show before each match (default 3). Not counted as hits.
- `lines_after` — search_source: How many source lines to show after each match (default 3); 0: none, the matching statement joined to its end. Not counted as hits.
- `exclude` — search_source: Substrings; a line containing any of them is dropped. Absent, no line is dropped.
- `packages` — search_source: Packages to scan (give this or source_objects), each an exact package name or a mask (`*` zero or more characters, `?` one character; `+`, `_`, `%` and `#` are characters of the name). A mask walks every package it matches, each with its subpackages unless include_subpackages is false: the more packages it matches, the longer the search runs. Every package is listed before the first source is read, so max_hits does not shorten that part: narrow a wide mask, or run the search in the background.
- `source_objects` — search_source: The objects to search, when you know where the text is (give this or packages): a program or an include with every include its source names, down to the last; a function group with its modules and includes; a class with its local includes; any other with its source. Each hit names its include or part. Not with include_subpackages, object_filter or object_types.
- `include_subpackages` — search_source, package_tree: Recurse into subpackages (default true). package_tree with flat: default false.
- `object_filter` — search_source: Glob applied to object names within each package (e.g. "Z*").
- `object_types` — search_source: Object types to scan, by main type; PROG scans programs with their includes (default all of them).
- `search_object_types` — search_object: Several types at once, each one object_type takes: one search per type, the objects found answered together; give this or object_type.
- `exclude_comments` — search_source: Skip col-1 '*' and full-line '"' comment lines (default false).
- `max_hits_per_object` — search_source: The most hits answered per object; absent, every hit.
- `max_hits` — search_source: The most hits of the whole answer in scan order, after max_hits_per_object. At the limit no new targets start. With single requests, in-flight targets finish. Absent, every object is read and every hit answered.
- `answer` — search_source: What each hit is answered as: snippets (line and snippet; the default), lines (line alone) or objects.
- `enable_all_types` — where_used: True selects every object type of the where-used scope (default false, the SAP default scope).
- `enable_only_types` — where_used: The only ADT object types searched, codes of the object's where-used scope.
- `disable_types` — where_used: ADT object types removed from the scope.
- `in_object` — where_used: One object that uses it, as a where-used answer names it (type and name): the answer is then its usages only, each with its method or section and source line; once per using object whose code lines are wanted.
- `object_identifiers` — where_used: The usages whose source lines are wanted, each by its object_identifier as an answer at detail full gives it: only the lines are read, no list, a few per call (4 was fastest, measured); taken alone, not with an object, objects, in_object or a type filter.
- `package_name` — package_tree: Package name (give this or package_names).
- `package_names` — package_tree: Several package names, read together (give this or package_name).
- `max_depth` — package_tree: Maximum depth of the walk; absent, every level.
- `include_descriptions` — package_tree: Each object's description in the answer (default false).
- `debug` — package_tree: Diagnostic metadata in the answer (counts, types, hierarchy; default false). Not with flat.
- `flat` — package_tree: True answers the objects of the packages one after another, each with its package, tech_name and uri, and the nodes SAP left unloaded (not_loaded), in place of the tree (default false).
- `user` — transports: The SAP user id whose requests are listed (default the session's user).
- `modifiable_only` — transports: Only modifiable (unreleased) requests (default true).
- `topic` — keyword_documentation: A topic name, as a documentation link of an earlier answer carries it (its object); give query or topic, not both.
- `topic_version` — keyword_documentation: The version that documentation link carries, sent as given; taken only with topic.
- `language` — keyword_documentation: The documentation's language, as a link carries it or as asked; without it, the system's default answers.
- `max_item_count` — adt_types: Most object types to read. Absent: SAP gives at most 100; the largest count it accepts is 2147483647.
- `with_short_descriptions` — object_list: With detail medium or full: read each object's description from its metadata (default: true).
- `structure_name` — structures: Structure name (or give structure_names).
- `structure_names` — structures: Several structure names, read together (give this or structure_name).
- `include_extensions` — structures: Also find extension (append) structures via where-used. Default true. Set false to skip the (slower) where-used lookups and return includes only.
- `type_name` — type_info: required. Name of the ABAP type.
- `include_structure_fallback` — type_info: When true (default), the name is also read as a DDIC structure; false leaves the structure read out.
- `object_search_pattern` — browse: Object name pattern: "*" matches any name, and a trailing "*" matches a prefix. Default: "*".
- `preselection` — browse: Facet preselections: the facet-value pairs the folders are filtered by.
- `facet_order` — browse: Order of the facets in the answer. Default: package, group, type.
- `with_versions` — browse: Include version information (default false).
- `ignore_short_descriptions` — browse: Leave out short descriptions (default false).
- `query` — search_source, search_object: required. keyword_documentation: optional. What to search for.
- `object_name` — where_used, object_list: The exact name of the object.
- `parent_type` — where_used: The holder's type, where the object's type does not fix it.
- `parent_name` — where_used: The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.
- `version` — search_source, structures: "active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.
- `max_results` — search_object: The most results to answer.
- `detail` — search_source, search_object, where_used, package_tree, transports, keyword_documentation, inactive_objects, adt_types, describe, structures, object_list, browse: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` — describe: required. where_used, object_list: optional. Several objects, read together (give this or object_type and object_name). where_used: the type filters apply to every object; parent_type and parent_name as for one object. describe: each item names one object by object_type and object_name, or by its name alone. object_list: each item names one object by object_type and object_name.
- `background` — search_source, search_object, where_used, package_tree, transports, keyword_documentation, describe, structures, object_list, browse: Default false: the result comes in the call, however long it takes. true: the read goes on in the background and the call answers a run_handle at once; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.

### HandlerTest

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Checks the syntax of a repository object, reads the status of an ABAP Unit test run by its id, reads the result of an ABAP Unit test run by its id, reads the status of a CDS unit test run by its id, reads the result of a CDS unit test run by its id, reads the status of an ATC run, reads an ATC run's findings, reads the stored ATC results, reads one stored ATC result with its findings, reads the system's ATC customizing with the check variant a run uses by default, lists the ATC check variants by a name pattern, reads the ATC checks a check variant can hold, the named ones with their parameters. Read a result only after its run has finished. The findings carry SAP's long texts where the worklist the result is loaded into holds them (SAP keeps that worklist seven days); otherwise the answer says first that the texts are short, and why. A finding can already be fixed. Place a finding by its message and statement: its position can be that of a later run (seen on another release). Runs on an ABAP session of its own; its result comes in the call. With background true the call gives a run_handle at once, and the result is read later under it. An ATC run's status is read in the call, on the instance's connection.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The check or test run: syntax (check the syntax of an object), unit_status (the status of an ABAP Unit run), unit_result (the result of an ABAP Unit run), cds_status (the status of a CDS unit test run), cds_result (the result of a CDS unit test run), atc_status (the status of an ATC run), atc_findings (the findings of an ATC run), atc_results (the stored ATC results), atc_result (one stored ATC result), atc_customizing (the ATC customizing), atc_variants (the ATC check variants), atc_checks (the ATC checks).
- `source_code` — syntax: Source to check instead of the saved one; nothing is saved. A type whose check reads only the saved source refuses it.
- `with_long_polling` — unit_status, cds_status: Use long polling while waiting for completion.
- `with_navigation_uris` — unit_result, cds_result: Include ADT navigation URIs in the result payload.
- `format` — unit_result, cds_result: Result format.
- `worklist_id` — atc_findings: required. The worklist identifier an ATC run answered.
- `created_by` — atc_results: required. Whose results: a user name, or * for every user.
- `central_only` — atc_results: true lists central results only.
- `age_min` — atc_results: Youngest age to list, in days.
- `age_max` — atc_results: Oldest age to list, in days; with neither age SAP lists today's results only.
- `display_id` — atc_result: required. The display ID of a stored ATC result.
- `from` — atc_result: The first finding of the stored ATC result to answer, from 1. With from or count, only that range, the total first; without both, every finding.
- `count` — atc_result: How many findings to answer from from; without it, to the last.
- `name` — atc_variants: required. Check variant name, or a pattern with *; * alone names every variant.
- `check_names` — atc_checks: Checks to read with their parameters, by name or class; absent, every check without parameters.
- `object_type` — syntax: required. The object's type.
- `object_name` — syntax: required. The exact name of the object.
- `parent_name` — syntax: The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.
- `version` — syntax: Of a program or a function group, omitted or "inactive" is each part as you have it, a part without an inactive version checked as active; "active" is the active main program, your other inactive parts checked too. Of any other type: "active" (default) activated, "inactive" saved, not activated.
- `run_id` — unit_status, unit_result, cds_status, cds_result, atc_status: required. The id the run action answered.
- `max_results` — atc_variants: The most results to answer.
- `detail` — unit_result, cds_result, atc_findings, atc_results, atc_result, atc_customizing, atc_variants, atc_checks: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `background` — atc_findings, atc_results, atc_result: Default false: the result comes in the call, however long it takes. true: the read goes on in the background and the call answers a run_handle at once; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.

### HandlerFeed

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Lists one page of the dumps, system messages or SAP Gateway errors, newest first, reads one dump or Gateway error by its link from a feed page. Runs on an ABAP session of its own; its result comes in the call. With background true the call gives a run_handle at once, and the result is read later under it.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The read: list (one page of a feed, at most 100 entries, 100 when top is absent), view (one dump or Gateway error, by its link).
- `feed_type` — list: Which runtime feed to list; the ABAP short dumps when omitted.
- `user` — list: Entries of this user.
- `runtime_error` — list: Dumps whose runtime error contains this text, in any case.
- `exception` — list: Dumps whose exception class contains this text, in any case.
- `object_name` — list: Dumps whose object name contains this text, in any case, and those SAP recorded none for: see program.
- `package` — list: Dumps whose object package contains this text, in any case, and those SAP recorded none for.
- `component` — list: Dumps whose application component contains this text, in any case, and those SAP recorded none for.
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
- `background` — Default false: the result comes in the call, however long it takes. true: the read goes on in the background and the call answers a run_handle at once; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.

### HandlerWrite

**Half:** `@mcp-abap-adt/compact-readonly-entries`

**Description:** [read-only] Checks whether a repository object can be deleted, validates a new repository object's name, lists the OData binding types the system offers, reads an activation run's status, reads an activation run's results.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The operation, required: delete_check (whether an object can be deleted), validate (check a new object's name), binding_types (the OData binding types the system offers), activation_status (an activation run's status), activation_results (an activation run's results).
- `package_name` — validate: The package of the new object.
- `description` — validate: The object's description; of a message class its short text, of a message its long text.
- `super_package` — validate: The package a new package belongs to, which must exist (SAP creates the package with no super package when the named one is missing). Without one the package is top level, which SAP allows for a structure package or a package in software component LOCAL ($ or TEST names, no transport layer); in an ABAP Cloud software component the top level is a structure package (SAP answers TR 462 to any other).
- `superclass` — validate: Superclass of the new class.
- `behavior_definition` — validate: The behavior definition a behavior implementation is for.
- `implementation_type` — validate: A behavior definition's implementation type.
- `root_entity` — validate: The CDS root entity of the behavior definition validated.
- `service_definition_name` — validate: The service definition a service binding binds.
- `service_binding_version` — validate: The binding's version, for its validation.
- `response_format` — binding_types: The format of the list of binding types.
- `with_long_polling` — activation_status: When true, the status read is held by SAP until the activation run ends, and answers its final status.
- `object_type` — delete_check, validate: required. The object's type. CDS_UNIT_TEST checks the CDS view's global test class. MESSAGE_CLASS checks it with all its messages. FUNCTION_MODULE requires description. BEHAVIOR_DEFINITION requires package_name and description. BEHAVIOR_IMPLEMENTATION requires package_name. METADATA_EXTENSION requires package_name and description. SERVICE_BINDING requires package_name.
- `object_name` — delete_check, validate: required. The exact name of the object.
- `parent_name` — delete_check, validate: The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.
- `run_id` — activation_status, activation_results: required. The id the run action answered.

### HandlerGetData

**Half:** `@mcp-abap-adt/compact-readonly-entries` (`compactDataEntries`). **Opt-in:** served only by a binary started with `--enable-data-tools` (`MCP_ENABLE_DATA_TOOLS`, `enable-data-tools`); off by default. SAP API Policy FAQ v1.3 (June 2026), Q33, says ADT APIs are not intended for reading application tables, exporting business data or running SQL against SAP systems; whether to enable it is the customer's decision.

**Description:** [read-only] Reads the data of an ABAP database table (TABL) or CDS view (DDLS), or the data an ABAP SQL SELECT selects, up to the number of records asked. Runs on an ABAP session of its own; its result comes in the call. With background true the call gives a run_handle at once, and the result is read later under it.

**Available in:** cloud, onprem

**Parameters:**

- `background` — Default false: the result comes in the call, however long it takes. true: the read goes on in the background and the call answers a run_handle at once; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP, true needs the state_handle of a long session.
- `object_name` — Without sql_query: the table or CDS view read, all columns. The exact name of the object.
- `sql_query` — ABAP SQL SELECT naming the columns, conditions and order to read.
- `max_rows` (required) — Most records to read, required. SAP refuses 0, and the largest count it accepts is 2147483646.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

### HandlerWrite

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Creates a repository object, writes a repository object under its lock, deletes a repository object, locks a repository object for editing, releases a lock, activates repository objects. Over Streamable HTTP a lock is taken inside a long session, and a lock that gives a non-empty lock_handle gives the state_handle of that session: send it as the state_handle argument of every call under the lock, the lock itself included (or in the x-mcp-state-handle header). Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header). Over Streamable HTTP an unlock runs under the state_handle the lock gave: send it as the state_handle argument (or in the x-mcp-state-handle header). With part edits, send the source_hash and the first_line/last_line the source-part read gave; for inactive use the last update's hash; reread on source_changed. A diff holds the bare code: the read's numbers are left out.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The operation, required: create (a new object), update (write an object under its lock), delete (remove an object), lock (lock an object for editing), unlock (release the lock lock_handle names), activate (activate one object, or several together).
- `part` — update: The part written: source (default) the source; metadata an include's or a form's metadata document (source_code); layout a form's XDP (layout); edits unified diffs of the source a part read gave (source_hash, edits). SAP keeps a form's writes only in this order: metadata, layout, source.
- `lock_handle` — unlock: required. update, delete: optional. The handle the lock answered. update sends its write under it (a class include under the lock of its class; a message class and a message take their own locks and need none). delete empties an include or deletes a type group, a form or a check variant under it. unlock releases it.
- `transport_request` — create, update, delete: The transport request the change is recorded in, not a task. Required for a transportable package.
- `package_name` — create: The package of the new object.
- `description` — create, update: The object's description; of a message class its short text, of a message its long text.
- `master_language` — create: Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `super_package` — create: The package a new package belongs to, which must exist (SAP creates the package with no super package when the named one is missing). Without one the package is top level, which SAP allows for a structure package or a package in software component LOCAL ($ or TEST names, no transport layer); in an ABAP Cloud software component the top level is a structure package (SAP answers TR 462 to any other).
- `package_type` — create: Package type of a new package.
- `software_component` — create: Software component of a new package.
- `transport_layer` — create: Transport layer of a new package.
- `record_changes` — create: Record changes of a new package.
- `application_component` — create: Application component of a new package.
- `superclass` — create: Superclass of the new class.
- `final` — create: Mark the new class final.
- `create_protected` — create: Protected constructor of the new class.
- `application` — create: Application area of a new program.
- `abap_language_version` — create: The form's ABAP language version: "cloudDevelopment" for a form printed through the released form API, "standard" otherwise. Absent, SAP's default (standard).
- `behavior_definition` — create: The behavior definition a behavior implementation is for.
- `implementation_type` — create: A behavior definition's implementation type.
- `service_definition_name` — create: The service definition a service binding binds.
- `service_name` — create, update: The binding's service name; at create the binding's name when absent.
- `service_version` — create, update: The binding's service version; 0001 when absent.
- `binding_variant` — create, update: The binding's variant; at create ODATA_V4_UI when absent.
- `desired_publication_state` — update: The binding's target publication state.
- `msgtext` — create, update: Message text. May contain placeholders &1 &2 &3 &4 (or &).
- `self_explanatory` — create, update: Mark the message as self-explanatory (no long text needed).
- `source_code` — update: The content written: the source, or the whole metadata document for a type written as one, or an include's metadata document with part metadata.
- `ddl_code` — update: Complete DDL source code of the table or structure.
- `ddl_source` — update: Complete DDL source code of the DDL source.
- `implementation_code` — update: Behavior implementation methods source code. The main source of the behavior pool is written as its class.
- `test_class_source` — update: ABAP source of the local test classes of a unit test.
- `data_provider` — update: The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER): a form's part source, set in the inactive source.
- `layout` — update: The layout, a whole XDP document (UTF-8): a form's part layout, replacing the form's.
- `checks` — update: Checks of a check variant to add, or to set values of where it holds them; every other check stays.
- `remove_checks` — update: Checks to remove from a check variant.
- `data_class` — update: Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.
- `size_category` — update: Size category, a digit from 0 to 9.
- `buffering` — update: Buffering; each field given replaces the stored one.
- `storage_type` — update: Storage type.
- `sharing_type` — update: Sharing type.
- `load_unit` — update: Load unit.
- `translation` — update: Translation value; the translation flags keep their stored values.
- `logging_enabled` — update: Whether changes to the table data are logged.
- `is_writable_by_amdp` — update: On the cloud: true allows AMDP writes; activation then needs buffering N, logging off and no replacement object.
- `symbols` — update: The text symbols: the whole list; symbols left out are deleted.
- `selections` — update: The selection texts (programs and function groups): the whole list; texts left out are deleted.
- `headings` — update: The list header and four column headers (programs and function groups); a heading given empty or left out is deleted.
- `source_hash` — update: With part edits: the source_hash of the version the diff rests on, as the part read gave it, or as update gave it after a change not yet activated.
- `edits` — update: With part edits: the edits to apply, at least one, each to its own place.
- `object_adt_type` — activate: The ADT type code of one object to activate, for a type object_type does not name, or a class's part as in objects.
- `preaudit` — activate: Run pre-audit checks before activation.
- `object_type` — create, update, delete, lock, unlock: required. activate: optional. The object's type. SERVICE_BINDING publishes or unpublishes the binding. MESSAGE_CLASS updates its description under a lock of its own. MESSAGE_CLASS_MESSAGE updates one message under locks of its own, creating it when the message class lacks it. CDS_UNIT_TEST deletes the CDS view's global test class whole. MESSAGE_CLASS deletes its messages with it.
- `object_name` — create, update, delete, lock, unlock: required. activate: optional. The exact name of the object.
- `parent_name` — The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.
- `include` — update, delete: A class's local include; the main source when omitted.
- `program_include` — update: An include by its name inside the program or function group; the object's own source when omitted.
- `version` — update: "active" (default) activated, "inactive" saved, not activated.
- `detail` — create, update, delete: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` — activate: The objects activated together, each by its ADT type code.

**On ABAP Cloud (`cloud`):** Creates a repository object, writes a repository object under its lock, deletes a repository object, locks a repository object for editing, releases a lock, activates repository objects. Over Streamable HTTP a lock is taken inside a long session, and a lock that gives a non-empty lock_handle gives the state_handle of that session: send it as the state_handle argument of every call under the lock, the lock itself included (or in the x-mcp-state-handle header). Over Streamable HTTP it runs under the lock's state_handle: send it as the state_handle argument of every call under the lock (or in the x-mcp-state-handle header). Over Streamable HTTP an unlock runs under the state_handle the lock gave: send it as the state_handle argument (or in the x-mcp-state-handle header). With part edits, send the source_hash and the first_line/last_line the source-part read gave; for inactive use the last update's hash; reread on source_changed. A diff holds the bare code: the read's numbers are left out.

**Parameters (`cloud`):**

- `action` (required) — The operation, required: create (a new object), update (write an object under its lock), delete (remove an object), lock (lock an object for editing), unlock (release the lock lock_handle names), activate (activate one object, or several together).
- `part` — update: The part written: source (default) the source; metadata an include's or a form's metadata document (source_code); layout a form's XDP (layout); edits unified diffs of the source a part read gave (source_hash, edits). SAP keeps a form's writes only in this order: metadata, layout, source.
- `lock_handle` — unlock: required. update, delete: optional. The handle the lock answered. update sends its write under it (a class include under the lock of its class; a message class and a message take their own locks and need none). delete empties an include or deletes a type group, a form or a check variant under it. unlock releases it.
- `transport_request` — create, update, delete: The transport request the change is recorded in, not a task. Required for a transportable package.
- `package_name` — create: The package of the new object.
- `description` — create, update: The object's description; of a message class its short text, of a message its long text.
- `master_language` — create: Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.
- `super_package` — create: The package a new package belongs to, which must exist (SAP creates the package with no super package when the named one is missing). Without one the package is top level, which SAP allows for a structure package or a package in software component LOCAL ($ or TEST names, no transport layer); in an ABAP Cloud software component the top level is a structure package (SAP answers TR 462 to any other).
- `package_type` — create: Package type of a new package.
- `software_component` — create: Software component of a new package.
- `transport_layer` — create: Transport layer of a new package.
- `record_changes` — create: Record changes of a new package.
- `application_component` — create: Application component of a new package.
- `superclass` — create: Superclass of the new class.
- `final` — create: Mark the new class final.
- `create_protected` — create: Protected constructor of the new class.
- `application` — create: Application area of a new program.
- `abap_language_version` — create: The form's ABAP language version: "cloudDevelopment" for a form printed through the released form API, "standard" otherwise. Absent, SAP's default (standard).
- `behavior_definition` — create: The behavior definition a behavior implementation is for.
- `implementation_type` — create: A behavior definition's implementation type.
- `service_definition_name` — create: The service definition a service binding binds.
- `service_name` — create, update: The binding's service name; at create the binding's name when absent.
- `service_version` — create, update: The binding's service version; 0001 when absent.
- `binding_variant` — create, update: The binding's variant; at create ODATA_V4_UI when absent.
- `desired_publication_state` — update: The binding's target publication state.
- `msgtext` — create, update: Message text. May contain placeholders &1 &2 &3 &4 (or &).
- `self_explanatory` — create, update: Mark the message as self-explanatory (no long text needed).
- `source_code` — update: The content written: the source, or the whole metadata document for a type written as one, or an include's metadata document with part metadata.
- `ddl_code` — update: Complete DDL source code of the table or structure.
- `ddl_source` — update: Complete DDL source code of the DDL source.
- `implementation_code` — update: Behavior implementation methods source code. The main source of the behavior pool is written as its class.
- `test_class_source` — update: ABAP source of the local test classes of a unit test.
- `data_provider` — update: The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER): a form's part source, set in the inactive source.
- `layout` — update: The layout, a whole XDP document (UTF-8): a form's part layout, replacing the form's.
- `data_class` — update: Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.
- `size_category` — update: Size category, a digit from 0 to 9.
- `buffering` — update: Buffering; each field given replaces the stored one.
- `storage_type` — update: Storage type.
- `sharing_type` — update: Sharing type.
- `load_unit` — update: Load unit.
- `translation` — update: Translation value; the translation flags keep their stored values.
- `logging_enabled` — update: Whether changes to the table data are logged.
- `is_writable_by_amdp` — update: On the cloud: true allows AMDP writes; activation then needs buffering N, logging off and no replacement object.
- `symbols` — update: The text symbols: the whole list; symbols left out are deleted.
- `selections` — update: The selection texts (programs and function groups): the whole list; texts left out are deleted.
- `headings` — update: The list header and four column headers (programs and function groups); a heading given empty or left out is deleted.
- `source_hash` — update: With part edits: the source_hash of the version the diff rests on, as the part read gave it, or as update gave it after a change not yet activated.
- `edits` — update: With part edits: the edits to apply, at least one, each to its own place.
- `object_adt_type` — activate: The ADT type code of one object to activate, for a type object_type does not name, or a class's part as in objects.
- `preaudit` — activate: Run pre-audit checks before activation.
- `object_type` — create, update, delete, lock, unlock: required. activate: optional. The object's type. SERVICE_BINDING publishes or unpublishes the binding. MESSAGE_CLASS updates its description under a lock of its own. MESSAGE_CLASS_MESSAGE updates one message under locks of its own, creating it when the message class lacks it. CDS_UNIT_TEST deletes the CDS view's global test class whole. MESSAGE_CLASS deletes its messages with it.
- `object_name` — create, update, delete, lock, unlock: required. activate: optional. The exact name of the object.
- `parent_name` — The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.
- `include` — update, delete: A class's local include; the main source when omitted.
- `program_include` — update: An include by its name inside the program or function group; the object's own source when omitted.
- `version` — update: "active" (default) activated, "inactive" saved, not activated.
- `detail` — create, update, delete: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.
- `objects` — activate: The objects activated together, each by its ADT type code.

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
- `position` — remove_object: required. The position of the object's entry in the task's object list, as HandlerRead with object_type TRANSPORT and this transport_number as object_name lists it. SAP accepts a removal whose object and position match no entry and removes nothing: the task's objects read afterwards show the result.
- `pgmid` — add_object, remove_object: The program id; R3TR, a workbench object's, when omitted.
- `target_number` — move_objects: required. The number of the task the entries move to.
- `objects` — move_objects: required. The entries to move, at least one, each with object_name, object_type, position (in the task they leave) and an optional pgmid.
- `object_name` — add_object, remove_object: required. The exact name of the object.
- `detail` — "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.

### HandlerRun

**Half:** `@mcp-abap-adt/compact-modify`

**Description:** Runs an ABAP classrun, runs an ABAP report, schedules an ABAP profiler trace for a later profiled run, with the parameters given, runs the ABAP Unit tests of chosen test classes, of a repository object or of every object in a package, giving the run's id at once or the finished result of the test classes, runs ATC checks on the active version of objects and packages.

**Available in:** cloud, onprem

**Parameters:**

- `action` (required) — The run: run (a class or a report, under a scheduled trace or plain), schedule (a profiler trace for a later profiled run), unit_run (run ABAP Unit tests), atc_run (start an ATC run).
- `profiler_id` — run: The profiler id of a scheduled trace. Given, the run goes under that trace and its answer carries the run's trace in short: its trace_id, when it was recorded and its runtime in microseconds, or that there is none; absent, the run is plain. A long process is traced with background true: its answer, the trace_id in it, is read under the run_handle when the user asks.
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
- `tests` — unit_run: Test classes to run, each named by its global class and its local test class (exactly one of tests and target).
- `target` — unit_run: What the run covers: an object (kind object, name, type) or a package (kind package, name, include_subpackages).
- `runner` — unit_run: async (default): starts the run and returns its run_id, whose status and result are read by run_id; suited to long suites. sync (tests only): one request that runs every test class of each container_class and returns the finished result. A target run is async.
- `title` — unit_run: Run title shown in ABAP Unit test logs; sent by the async runner.
- `context` — unit_run: Run context label; sent by the async runner.
- `scope` — unit_run: ABAP Unit test scope flags.
- `risk_level` — unit_run: Allowed risk levels.
- `duration` — unit_run: Allowed duration classes.
- `atc_objects` — atc_run: required. The objects to check; one run may cover several. A package covers what is inside it; an include is checked as the object that owns it: parent_name names the function group of a function include, include the local include of a class.
- `check_variant` — atc_run: ATC check variant. Omitted, the system's own default variant is used.
- `max_findings` — atc_run: Cap on findings the run records (maximumVerdicts). A whole number, at least 1. Absent, SAP's own.
- `wait` — atc_run: Hold the request until the checks finish and answer the finding counts. Default false: the run starts and answers a run_id to poll.
- `object_type` — run: required. The object's type.
- `object_name` — run: required. The exact name of the object.
- `background` — run: Default false: the result comes in the call, however long it takes. true: the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard removes it. A started run cannot be stopped. Over Streamable HTTP, true needs the state_handle of a long session.

**On ABAP Cloud (`cloud`):** Runs an ABAP classrun, schedules an ABAP profiler trace for a later profiled run, with the parameters given, runs the ABAP Unit tests of chosen test classes, of a repository object or of every object in a package, giving the run's id at once or the finished result of the test classes, runs ATC checks on the active version of objects and packages.

**Parameters (`cloud`):**

- `action` (required) — The run: run (a class, under a scheduled trace or plain), schedule (a profiler trace for a later profiled run), unit_run (run ABAP Unit tests), atc_run (start an ATC run).
- `profiler_id` — run: The profiler id of a scheduled trace. Given, the run goes under that trace and its answer carries the run's trace in short: its trace_id, when it was recorded and its runtime in microseconds, or that there is none; absent, the run is plain. A long process is traced with background true: its answer, the trace_id in it, is read under the run_handle when the user asks.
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
- `tests` — unit_run: Test classes to run, each named by its global class and its local test class (exactly one of tests and target).
- `target` — unit_run: What the run covers: an object (kind object, name, type) or a package (kind package, name, include_subpackages).
- `runner` — unit_run: async (default): starts the run and returns its run_id, whose status and result are read by run_id; suited to long suites. sync (tests only): one request that runs every test class of each container_class and returns the finished result. A target run is async.
- `title` — unit_run: Run title shown in ABAP Unit test logs; sent by the async runner.
- `context` — unit_run: Run context label; sent by the async runner.
- `scope` — unit_run: ABAP Unit test scope flags.
- `risk_level` — unit_run: Allowed risk levels.
- `duration` — unit_run: Allowed duration classes.
- `atc_objects` — atc_run: required. The objects to check; one run may cover several. A package covers what is inside it; an include is checked as the object that owns it: parent_name names the function group of a function include, include the local include of a class.
- `check_variant` — atc_run: ATC check variant. Omitted, the system's own default variant is used.
- `max_findings` — atc_run: Cap on findings the run records (maximumVerdicts). A whole number, at least 1. Absent, SAP's own.
- `wait` — atc_run: Hold the request until the checks finish and answer the finding counts. Default false: the run starts and answers a run_id to poll.
- `object_type` — run: required. The object's type.
- `object_name` — run: required. The exact name of the object.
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

**Description:** Runs JavaScript programs in QuickJS with access to the session's MCP tools, in parallel, until each has ended, stops one of this session's script runs by its handle, reads one of this session's script runs by its handle, with its state and result, lists this session's script runs, reads one of this session's background runs by its run_handle, with the answer of one that has ended, lists this session's background runs, running, finished and cancelled, discards one of this session's background runs by its run_handle: a running read is cancelled and its session logged off, the answer of one that has ended deleted. In the program, mcp.call(name, args) calls a tool and resolves to its result: read structuredContent.answer.data, as the text in content may name the same things otherwise. The session-bound tools (long and leftover sessions, the debugger batch), the background-run tools and the script tools stay outside the program; it may start a script and wait for it, down to the server's nesting depth. Where the resource tools are available, a program that may run again is better saved once as a script and run by its uri as script_uri than sent again through the context; args carry what changes between runs. A call that waits ends with the run. The client's per-tool time limit bounds that wait, and a call cut by it stops its run; work larger than that limit is split into runs (by root, package or objects) that each fit. A result above the server's size limit comes as data_stored (the uris of session resources, plus its summary when the script answered one); where storing fails it comes whole, with a warning.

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
- `number` — answers: One batch number to read (an integer of at least 1); give this or numbers, not both.
- `numbers` — answers: Several batch numbers to read, answered in the order given; give this or number, not both.

### HandlerAbapGit

**Half:** abapGit tools of `@mcp-abap-adt/lib` (`HandlerAbapGit` in every compact binary: its reads under `--set ro`, every action under `--set rw`), always listed; a call on a system whose discovery does not list abapGit is refused `abapgit_not_served`

**Description:** Reads the linked abapGit repositories, checks a remote repository, reads a repository's staging, checks a repository's connection to its remote, reads a repository file, links a package to a remote repository, unlinks a repository from its package, pulls a repository, pushes a commit to a remote branch, switches a repository's branch.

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

**On ABAP Cloud (`cloud`):** Reads the linked abapGit repositories, checks a remote repository, reads what an import would change, reads a repository's staging, checks a repository's connection to its remote, reads a repository file, reads a run's error log, links a package to a remote repository, unlinks a repository from its package, pulls a repository, pushes a commit to a remote branch.

**Parameters (`cloud`):**

- `action` (required) — The operation, required: repos (the linked repositories), external_repo (what a remote repository offers), modified_objects (what an import would change), staging (what changed), checks (the repository's connection to its remote), file (one file of the repository), error_log (a run's log), link (link a package to a remote repository), unlink (end a repository's binding to its package), pull (import the remote branch), push (commit and push chosen objects).
- `repository_key` — modified_objects, staging, checks, file, error_log, unlink, pull, push: required. repos: optional. The key of a linked repository, as the repository list answers it; where it is optional, only the repository with this key is listed.
- `package_name` — link: required. repos: optional. The ABAP package the repository is linked to, or that the call links; where it is optional, only the repository linked to this package is listed.
- `url` — external_repo, link: required. The remote repository URL over HTTPS, without a user, a password, a query or a fragment.
- `branch` — link: required. The branch, as the check of the remote repository lists it (for example refs/heads/main).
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
- `detail` — repos, external_repo, modified_objects, staging, error_log: "terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.

## Streamable HTTP Binaries

`mcp-abap-adt-compact-http` (Streamable HTTP) serves the tools of `mcp-abap-adt-compact` without `HandlerSession.leftover_list`, `HandlerSession.leftover_logoff`, which are stdio's only, and beside them:

- **The `state_handle` argument.** Every tool it serves declares one more, optional argument, `state_handle` (string): "The state_handle HandlerSession open answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused." A tool whose own schema declares `state_handle` (the debugger tools) keeps its own declaration, required where it is required. No stdio binary declares it; the parameters listed per tool above are the stdio ones, without it.
- **The long session:** `HandlerSession`, served by no stdio binary in this form. Its parameters below are the ones this binary registers, `state_handle` included.

### HandlerSession (Streamable HTTP)

**Description:** [read-only] Opens a long session on this server, closes a long session.

**Parameters:**

- `action` (required) — open: open a long session and answer its state_handle. close: close the long session the state_handle names (its script runs stopped); refused while it holds a lock, which is released first.
- `state_handle` — The state_handle HandlerSession open answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused.


/**
 * Compact's own texts (spec M1): every field text and purpose a compact tool
 * shows that it once read from a core object or a text it shared with core,
 * copied here and kept by compact alone. No module outside compact imports
 * this table (`compactOwnTexts.test.ts`), so editing a text here changes the
 * compact `tools/list` and never core's: core keeps its own words where they
 * were.
 *
 * Keyed by group and field; until the groups exist, by today's tool name.
 * `common` holds the texts several compact tools state alike. A text is the
 * field's words alone: the tool that serves it may scope it by its actions
 * (`atc_run: …`).
 */

/** The background words of compact's long reads, before what each read adds. */
const LONG_BACKGROUND =
  'Default false: the result comes in the call, however long the read takes. true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs. Over Streamable HTTP without the state_handle of a long session, true is refused.';

/** What a script run takes, alone or as one of several. */
const SCRIPT = {
  script:
    "The program's body, run as an async function: mcp.call(name, args) calls a tool of this session and resolves to the tool's result; the value the body gives back with return is the run's result.",
  script_uri:
    "The uri of a resource of kind script (HandlerResource write with kind script answers one), or another script URI the server's store reads. Supply either script or script_uri.",
  args: 'A JSON object the program reads as the global args, with either script or script_uri; absent, args is {}.',
};

/**
 * The trace views' `entry_name` (HandlerRead): a constant, as it was in
 * HandlerProfile's block beside the schedule's `description` field (a
 * literal `name` beside a `description` reads as a tool definition to the
 * description sweep).
 */
const PROFILE_NAME_FILTER =
  'Mode "raw": keep the items whose name holds this text, case ignored: a hit list item by its description and its calling and called programs, a statement by its text and its calling program, a database access by its table and its SQL.';

/**
 * A run target's `name` (HandlerRun): a constant, since the block holds the
 * schedule's `description` field too (a literal `name` beside a
 * `description` reads as a tool definition to the description sweep).
 */
const RUN_TARGET_NAME = 'Name of the object or the package.';

export const FIELD_TEXTS = {
  common: {
    long_background: LONG_BACKGROUND,
    version:
      '"active" (default) activated, "inactive" saved, not activated, "workingArea" ADT working area.',
    /** Each version value's words: a field that takes fewer values says only theirs (§12.4). */
    version_values: {
      active: '"active" (default) activated',
      inactive: '"inactive" saved, not activated',
      workingArea: '"workingArea" ADT working area',
    },
    start_line:
      'First line of the source to answer, from 1. Without it, from the first line.',
    end_line:
      'Last line of the source to answer, included. Without it, to the last line.',

    MESSAGE_CLASS_NAME:
      'Message class name (for a message, the class holding it).',
    MESSAGE_NUMBER: 'Message number, as SAP writes it, such as "001".',
    msgtext: 'Message text. May contain placeholders &1 &2 &3 &4 (or &).',
    self_explanatory:
      'Mark the message as self-explanatory (no long text needed).',
    object_name:
      'Object name. A function module is named GROUP|MODULE, its function group first, or alone: then the group the repository search names.',

    detail:
      '"terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer; "raw" SAP response.',
    detail_terse_full:
      '"terse" (default) identifiers and summaries; "full" whole answer.',
    detail_no_raw:
      '"terse" (default) identifiers and summaries; "medium" all items, main properties; "full" whole answer.',

    state_handle:
      'The state_handle HandlerSession open answered: the call runs inside that long session, on the server instance that holds its state. Without it the call runs on a new instance, and a call that would create state (a lock, a batch, a debug session, a read envelope, a resource, a run) is refused.',

    /**
     * The shared contract's texts (spec §12, SC1–SC13): every group that
     * declares a shared field states these words (`sharedFields.ts`), each
     * scoped by the actions that take it.
     */
    contract: {
      object_type: "The object's type.",
      object_name: 'The exact name of the object.',
      parent_name:
        'The name of the object that holds it: the function group of a function module or include, the message class of a message, the program of a variant, the owner of text elements.',
      parent_type:
        "The holder's type, where the object's type does not fix it.",
      include: "A class's local include; the main source when omitted.",
      program_include:
        "An include by its name inside the program or function group; the object's own source when omitted.",
      run_id: 'The id the run action answered.',
      run_handle:
        'The run_handle a long call answered when it started in the background.',
      query: 'What to search for.',
      max_results: 'The most results to answer.',
      limit: 'The most items to answer, from offset.',
      offset: 'The items to skip before the first answered, from 0.',
      top: 'The most entries to answer, ranked first.',
      /** SC8: one lead, a tail per kind of action, the HTTP clause once. */
      background: {
        lead: 'Default false: the result comes in the call, however long it takes.',
        read: 'true: the read runs in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard cancels the background run while it runs.',
        run: 'true: the run goes on in the background on an ABAP session of its own and the call answers at once with a run_handle; HandlerScript run_get answers its result once, run_discard removes it. A started run cannot be stopped.',
        http: 'Over Streamable HTTP, true needs the state_handle of a long session.',
      },
      /** SC10: one handle, the instance's state. */
      state_handle: {
        lead: "The handle of this server's state.",
        opening: 'answer it when it is omitted',
        http: 'over Streamable HTTP HandlerSession open answers the same handle. Every other action takes it.',
      },
      /** SC12: the words a per-action required field's text starts with. */
      required: 'required.',
    },
  },
  HandlerCreate: {
    master_language:
      "Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.",
    abap_language_version:
      'The form\'s ABAP language version: "cloudDevelopment" for a form printed through the released form API, "standard" otherwise. Absent, SAP\'s default (standard). Taken by ADOBE_FORM create.',

    class_name: 'ABAP class name.',
    behavior_definition:
      'Behavior definition the implementation is for (BEHAVIOR_IMPLEMENTATION, required there).',
    program_name: 'ABAP program name.',
    domain_name: 'ABAP domain name.',
    function_module_name: 'ABAP function module name.',
    function_group_name: 'ABAP function group name.',
    package_name: 'ABAP package name.',
    ddl_name: 'DDL source name (CDS view, AMDP table function, etc.).',
    description: 'Human-readable object description.',
    transport_request: 'Transport request id (if required by system).',
    super_package:
      'PACKAGE create. Optional: the package this package belongs to, which must exist (SAP creates the package with no super package when the named one is missing). Without one the package is top level, which SAP allows for a structure package or a package in software component LOCAL ($ or TEST names, no transport layer); in an ABAP Cloud software component the top level is a structure package (SAP answers TR 462 to any other).',
    package_type: 'Package type (PACKAGE create).',
    software_component: 'Software component (PACKAGE create).',
    transport_layer: 'Transport layer (PACKAGE create).',
    record_changes: 'Record changes (PACKAGE create).',
    application_component: 'Application component (PACKAGE create).',
    superclass: 'Superclass name (CLASS create).',
    final: 'Mark the class final (CLASS create).',
    create_protected: 'Protected constructor (CLASS create).',
    application: 'Application area (PROGRAM create).',
    table_name: 'Table name.',
    structure_name: 'Structure name.',
    data_element_name: 'Data element name.',
    interface_name: 'Interface name.',
    include_name: 'Include name.',
    type_group_name: 'Type group name, up to 5 characters.',
    adobe_form_name: 'Adobe form name, up to 30 characters.',
    table_type_name: 'Table type name.',
    service_definition_name: 'Service definition name.',
    service_binding_name: 'Service binding name.',
    service_name:
      'Service name of the binding (SERVICE_BINDING create); the binding name when absent.',
    service_version:
      'Service version of the binding (SERVICE_BINDING create); 0001 when absent.',
    binding_variant:
      'Binding variant (SERVICE_BINDING create); ODATA_V4_UI when absent.',
    generic_name:
      'Object name for handlers that require a generic `name` (behavior definition, metadata extension).',
    implementation_type: 'Behavior definition implementation type.',

    class_name_behavior:
      'A behavior implementation is named by its behavior pool class.',
    function_group_of_module: 'For a function module, its function group.',
    service_definition_of_binding:
      'For a service binding, the definition it binds.',
  },
  HandlerUpdate: {
    data_provider:
      'The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER).',
    layout: 'The layout, a whole XDP document (UTF-8).',
    data_class:
      'Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.',
    size_category: 'Size category, a digit from 0 to 9.',
    buffering: 'Buffering; each field given replaces the stored one.',
    buffering_allowed:
      'Whether buffering is allowed: N (not allowed), X (allowed), A (allowed but switched off).',
    buffering_type:
      'Buffering type: P (single records), G (generic area), X (fully buffered).',
    buffering_area_key_fields:
      'Number of key fields of a generic area; goes with type G, given here or stored.',
    storage_type: 'Storage type.',
    sharing_type: 'Sharing type.',
    load_unit: 'Load unit.',
    translation:
      'Translation value; the translation flags keep their stored values.',
    logging_enabled: 'Whether changes to the table data are logged.',
    is_writable_by_amdp:
      'TABLE_SETTINGS on the cloud: true allows AMDP writes; activation then needs buffering N, logging off and no replacement object.',
    symbols: 'The text symbols: the whole list; symbols left out are deleted.',
    symbolKey: 'Symbol key, up to 3 characters.',
    symbolText: 'Symbol text, up to its maximum length.',
    symbolMaxLength: 'Maximum length of the text.',
    selections:
      'The selection texts (programs and function groups): the whole list; texts left out are deleted.',
    selectionName:
      'Name of the parameter or select-option, up to 8 characters.',
    selectionText: 'Selection text, up to 30 characters.',
    selectionDdicReference:
      "true takes the dictionary field's label as the text, in place of text.",
    headings:
      'The list header and four column headers (programs and function groups); a heading given empty or left out is deleted.',

    description:
      'The new short description of a message class, or the long description of a message.',
    lock_handle:
      'The lock handle of the object (for a class include, of the class): the write is sent under it.',
    transport_request:
      "Transport request id, sent as the write's corrNr (the types whose description names it).",
    class_name: 'ABAP class name.',
    program_name: 'ABAP program name.',
    domain_name: 'ABAP domain name.',
    function_module_name: 'ABAP function module name.',
    function_group_name: 'ABAP function group name.',
    package_name: 'ABAP package name.',
    ddl_name: 'DDL source name (CDS view, AMDP table function, etc.).',
    ddl_source: 'Complete DDL source code (for DDL update).',
    table_name: 'Table name.',
    structure_name: 'Structure name.',
    data_element_name: 'Data element name.',
    interface_name: 'Interface name.',
    include_name: 'Include name.',
    type_group_name: 'Type group name, up to 5 characters.',
    adobe_form_name: 'Adobe form name, up to 30 characters.',
    table_type_name: 'Table type name.',
    service_definition_name: 'Service definition name.',
    service_binding_name: 'Service binding name.',
    service_name:
      'Published service name (SERVICE_BINDING, an OData V2 binding).',
    service_version:
      'Published service version (SERVICE_BINDING, an OData V2 binding). Default 0001.',
    generic_name:
      'Object name for handlers that require a generic `name` (behavior definition, metadata extension).',
    ddl_code: 'Complete DDL source code of the table or structure.',
    implementation_code: 'Behavior implementation methods source code.',
    test_class_source: 'ABAP source of the local test classes of a unit test.',
    test_class_code: 'Updated source for the local test class.',
    local_types_code: 'Updated source for class local types.',
    definitions_code: 'Updated source for class local definitions.',
    macros_code: 'Updated source for class local macros.',
    binding_variant: 'Service binding variant (service binding update).',
    desired_publication_state:
      'Target publication state (service binding update).',

    lock_handle_own:
      ' Required, except for a message class or a message, whose update takes its own locks.',
    source_code_lead: 'The content written: the source',
    source_code_metadata:
      ', or the whole metadata document for a type written as one',
    source_code_include:
      ', or for an INCLUDE with part metadata its metadata document',
    implementation_code_class:
      ' The main source of the behavior pool is written as CLASS.',
    part_lead: 'The part written:',
    part_include:
      'for an INCLUDE source (when absent) its source, metadata its metadata document',
    part_form:
      "for an ADOBE_FORM (required) metadata its metadata document as read back (source_code), layout its XDP (layout), source its data provider (data_provider); SAP keeps a form's writes only in this order: metadata, layout, source",
    part_alone: ' No other type takes it.',
  },
  HandlerGetPartial: {
    address_type: 'ADT element type.',
    address_include: 'ADT include address.',
    address_scope: 'Enclosing names, outermost first.',
    address_occurrence: 'Ordinal of same-event handlers in the include.',
    address: 'Short addresses must match uniquely.',
    ref: 'Verbatim outline ref.',
    source_of:
      'Parts view: ADT element types whose source comes with the elements.',

    element_types: 'Index or parts view: keep these ADT element types.',
    element_name:
      'Index or parts view: exact element name or a * mask, case ignored.',
    parent:
      'Index or parts view: keep children of this enclosing element name, case ignored.',
    view: 'Outline view. Without a filter or page size, defaults to kinds (counts by type and include). With a filter or page size, defaults to index (element names and source addresses or refs where available). Parts includes element interfaces.',
    limit: 'Maximum number of elements in an index page.',
    offset:
      'Zero-based index offset. Requires limit. Use next_offset from the previous page with the same filters.',
    occurrence:
      'With an event read: which block of a repeated event name in its include, from 1, as list gives it.',
    include:
      'With an event read: the include list names the event under, for a name found in several includes.',
    local_class:
      "With a method read: the local or test class the method belongs to, as list names it; omit for the class's own methods.",
    object_name: 'ABAP object name.',
    function_group_name:
      'Enclosing function group of a function module; without it, the group the repository search names.',
    start_line:
      "First line to read: with targets counted from the element (1 its first line); with read the include line, as list and the answer's first_line give it.",
    end_line: 'Inclusive last line to read, in the numbering start_line uses.',

    read_none: 'One unit by name; the types served have none.',
    read_lead: 'One unit by name instead of targets:',
    read_lines:
      'With it start_line and end_line are include lines, as list gives them.',
    read_of_group: 'its group with name the module',
    read_group: 'with name the module',
    name_lead: 'With a read that names its unit',
    name_units: {
      method: 'a method',
      event: 'an event',
      form: 'a form',
      module: 'a function module',
    },
    name_module:
      ' (a function module read of a FUNCTION_MODULE: its object_name, the same name optional here)',
    name_tail: ": the unit's name",
    list_none: 'Unit names; the types served have none.',
    list_lead: 'Unit names with their include and first and last line:',
    targets:
      "Element addresses, each the element's ADT type and name as the outline gives them, or outline refs (copy refs verbatim); omit targets to browse the outline, omit view, filters and pagination with targets, and select one target for a range.",
  },
  HandlerUpdatePartial: {
    part_diff:
      'Hunk line 1 is first_line (e.g. @@ -1,3 +1,3 @@), not include numbering.',
    include_diff: "Hunk line 1 is the include's first line.",

    object_name: 'ABAP object name, as the part was read.',
    function_group_name:
      'Enclosing function group of a function module; without it, the group the repository search names.',
    include:
      "The include HandlerGetPartial gave the part in (its include): of a class its main source or a local include; of an interface, a program or a function module its own source; of an include the include; of a function group one of its includes. A program's include and a function module are written under their own type.",
    source_hash:
      'The source_hash of the version the diff rests on: as HandlerGetPartial gave it, or as this tool gave it after a change not yet activated.',
    version:
      "The version the diff rests on: active (default), or inactive for one's own unactivated change.",
    edits: 'The edits to apply, at least one, each to its own place.',
    lock_handle:
      "The handle of the lock held on the include's object: the class for any of its includes; the program, interface, include or function module for its own source; for an include of a function group the include, locked as FUNCTION_INCLUDE with its function_group_name.",
    transport_request:
      'Transport request number, not a task. Required for transportable packages.',
  },
  HandlerSearch: {
    /** The `action` field's lead, before the open actions' words. */
    action: 'The search or read',
    action_words: {
      search_source:
        'search_source (ABAP source text, query its substring, in the objects named, a program with its includes, or in packages when its location is unknown)',
      search_object:
        "search_object (objects by name, query the name or a mask such as 'MARA*'; absent max_results, SAP gives at most 200)",
      where_used:
        'where_used (the objects that use an object: object_type and object_name, a function module or a message with parent_name its function group or message class; a use by a name held in a variable is not listed)',
      package_tree:
        'package_tree (a package with its subpackages and their objects)',
      transports: "transports (a user's transport requests)",
      keyword_documentation:
        'keyword_documentation (the ABAP keyword documentation: query a word or phrase, or topic; give one of them)',
      inactive_objects: "inactive_objects (the system's inactive objects)",
      adt_types: 'adt_types (the ADT repository type codes)',
      describe:
        'describe (repository objects by their known names, each with its type when known)',
      structures:
        'structures (the DDIC structures nested in or appended to a structure)',
      type_info: 'type_info (a type name when its DDIC kind is unknown)',
      object_list:
        'object_list (every object inside a program, class, function group or other composite object other than a package: object_type and object_name, or objects)',
      browse:
        'browse (the virtual folders that group repository objects by package, group, type and other facets, for a name pattern)',
    },
    pairs: {
      search_source:
        'searches ABAP source for text in the objects named, a program with its includes, or in packages when its object is unknown',
      search_object: 'finds repository objects by name',
      where_used: 'finds where a repository object is used',
      package_tree: 'reads a package with its subpackages and their objects',
      transports: "reads a user's transports",
      keyword_documentation: 'reads the ABAP keyword documentation',
      inactive_objects: "reads the system's inactive objects",
      adt_types: 'reads the ADT repository type codes',
      describe: 'describes repository objects by their known names',
      structures:
        'finds the DDIC structures nested in or appended to a structure',
      type_info: 'reads a type whose DDIC kind is unknown',
      object_list: 'lists every object inside a composite object',
      browse: 'browses the repository by facets for a name pattern',
    },
    object_type:
      "The object's type, in the system's vocabulary: a name of the system's object types list or an ADT type code, either case, or a name standing for a code, written in lower case: view is a CDS view (DDLS), dbview a dictionary view (VIEW). A value in upper case is a name or a code first, so VIEW is the dictionary views; it is a name only when it is neither.",
    item_object_type: "The object's type, as object_type takes it.",
    source_objects:
      'The objects to search, when you know where the text is (give this or packages): a program or an include with every include its source names, down to the last; a function group with its modules and includes; a class with its local includes; any other with its source. Each hit names its include or part. Not with include_subpackages, object_filter or object_types.',
    source_object_adt_type:
      'ADT object type: a code, or the main type before its slash.',
    query2:
      'A second substring; when set, both query and query2 must appear on the same line.',
    exclude:
      'Substrings; a line containing any of them is dropped. Absent, no line is dropped.',
    packages:
      'Packages to scan (give this or source_objects), each an exact package name or a mask (`*` zero or more characters, `?` one character; `+`, `_`, `%` and `#` are characters of the name). A mask walks every package it matches, each with its subpackages unless include_subpackages is false: the more packages it matches, the longer the search runs. Every package is listed before the first source is read, so max_hits does not shorten that part: narrow a wide mask, or run the search in the background.',
    include_subpackages: 'Recurse into subpackages (default true).',
    object_filter:
      'Glob applied to object names within each package (e.g. "Z*").',
    object_types:
      'Object types to scan, by main type; PROG scans programs with their includes (default all of them).',
    search_object_types:
      'Several types at once, each one object_type takes: one search per type, the objects found answered together; give this or object_type.',
    exclude_comments:
      "Skip col-1 '*' and full-line '\"' comment lines (default false).",
    max_hits_per_object:
      'The most hits answered per object; absent, every hit.',
    max_hits:
      'The most hits of the whole answer in scan order, after max_hits_per_object. At the limit no new targets start. With single requests, in-flight targets finish. Absent, every object is read and every hit answered.',
    answer:
      'What each hit is answered as: lines (the default at detail terse), snippets (the default at medium and full) or objects.',
    objects:
      'Several objects, read together (give this or object_type and object_name).',
    // A field's words for one action, said only where that action is served.
    facts: {
      object_type: {
        search_object:
          "search_object: a logical database's program (SAPDB<ldb>) is filed as LDBA, not PROG: search it with LDBA or untyped.",
        where_used:
          'where_used takes an ADT type code of the where-used scope (either case), or a name standing for one; a main type, the part of a code before its slash, stands for its code when exactly one code of the scope has it.',
      },
      include_subpackages: {
        package_tree: 'package_tree with flat: default false.',
      },
      objects: {
        where_used:
          'where_used: the type filters apply to every object; parent_type and parent_name as for one object.',
        describe:
          'describe: each item names one object by object_type and object_name, or by its name alone.',
        object_list:
          'object_list: each item names one object by object_type and object_name.',
      },
    },
    enable_all_types:
      'True selects every object type of the where-used scope (default false, the SAP default scope).',
    enable_only_types:
      "The only ADT object types searched, codes of the object's where-used scope.",
    disable_types: 'ADT object types removed from the scope.',
    in_object:
      'One object that uses it, as a where-used answer names it (type and name): the answer is then its usages only, each with its method or section and source line; once per using object whose code lines are wanted.',
    in_object_type: 'Its type as the where-used answer names it',
    in_object_name: 'Its name',
    object_identifiers:
      'The usages whose source lines are wanted, each by its object_identifier as an answer at detail full gives it: only the lines are read, no list, a few per call (4 was fastest, measured); taken alone, not with an object, objects, in_object or a type filter.',
    package_name: 'Package name (give this or package_names).',
    package_names:
      'Several package names, read together (give this or package_name).',
    max_depth: 'Maximum depth of the walk; absent, every level.',
    include_descriptions:
      "Each object's description in the answer (default false).",
    debug:
      'Diagnostic metadata in the answer (counts, types, hierarchy; default false). Not with flat.',
    flat: 'True answers the objects of the packages one after another, each with its package, tech_name and uri, and the nodes SAP left unloaded (not_loaded), in place of the tree (default false).',
    user: "The SAP user id whose requests are listed (default the session's user).",
    modifiable_only: 'Only modifiable (unreleased) requests (default true).',
    topic:
      'A topic name, as a documentation link of an earlier answer carries it (its object); give query or topic, not both.',
    topic_version:
      'The version that documentation link carries, sent as given; taken only with topic.',
    language:
      "The documentation's language, as a link carries it or as asked; without it, the system's default answers.",
    max_item_count:
      'Most object types to read. Absent: SAP gives at most 100; the largest count it accepts is 2147483647.',
    with_short_descriptions:
      "With detail medium or full: read each object's description from its metadata (default: true).",
    structure_name: 'Structure name (or give structure_names).',
    structure_names:
      'Several structure names, read together (give this or structure_name).',
    include_extensions:
      'Also find extension (append) structures via where-used. Default true. Set false to skip the (slower) where-used lookups and return includes only.',
    type_name: 'Name of the ABAP type.',
    include_structure_fallback:
      'When true (default), the name is also read as a DDIC structure; false leaves the structure read out.',
    object_search_pattern:
      'Object name pattern: "*" matches any name, and a trailing "*" matches a prefix. Default: "*".',
    preselection:
      'Facet preselections: the facet-value pairs the folders are filtered by.',
    facet: 'Facet name.',
    values: 'Facet values.',
    facet_order:
      'Order of the facets in the answer. Default: package, group, type.',
    with_versions: 'Include version information (default false).',
    ignore_short_descriptions: 'Leave out short descriptions (default false).',
  },
  HandlerActivate: {
    parent: {
      lead: 'The function group the object belongs to; its address is built from it.',
      required: 'Required for',
      include: 'a function include',
      function_module: 'a function module',
      and: ' and ',
      module:
        'A function module may leave it out: then the group the repository search names.',
      texts:
        'With PROG/PX, the function group whose text elements are activated.',
    },

    codeType: 'ADT object type code.',
    object_name:
      'Object name (single form). A function module is named GROUP|MODULE, its function group first; or the module alone, with function_group_name or without it: then the group the repository search names.',
    function_group_name:
      "A function module's function group (single form, FUNCTION_MODULE).",
    objects: 'The objects activated together (list form).',
    name: 'Object name.',
    uri: 'Optional ADT object URI.',
    preaudit: 'Run pre-audit checks before activation.',

    object_adt_type: 'ADT object type code of the object (single form).',
    object_type: 'ABAP object type, in the single form.',
  },
  HandlerVersionHistory: {
    object_name: 'Object name.',
    function_group_name:
      'Owning group of a function module. GROUP|MODULE in object_name also identifies it.',
    content_uri:
      "Content address from the object's version history on the connected system.",
    content_uri_from:
      "Content address of the OLD/base version from the object's version history on the connected system.",
    content_uri_to:
      "Content address of the NEW/compare version from the object's version history on the connected system.",
  },
  HandlerRun: {
    action: 'The run',
    action_words: {
      run: 'run (a class or a report, under a scheduled trace or plain)',
      // Where a class is the one target (ABAP Cloud, or a report's run denied).
      run_class: 'run (a class, under a scheduled trace or plain)',
      // Where a report is the one target (a class's run denied).
      run_program: 'run (a report, under a scheduled trace or plain)',
      schedule: 'schedule (a profiler trace for a later profiled run)',
      unit_run: 'unit_run (run ABAP Unit tests)',
      atc_run: 'atc_run (start an ATC run)',
    },
    pairs: {
      // No type named as a word: object_type's enum states them.
      run_class: 'runs an ABAP classrun',
      run_program: 'runs an ABAP report',
      schedule:
        'schedules an ABAP profiler trace for a later profiled run, with the parameters given',
      unit_run:
        "runs the ABAP Unit tests of chosen test classes, of a repository object or of every object in a package, giving the run's id at once or the finished result of the test classes",
      atc_run: 'runs ATC checks on objects and packages',
    },
    profiler_id:
      'The profiler id of a scheduled trace. Given, the run goes under that trace; absent, the run is plain.',

    description: 'Profiler trace description.',
    all_procedural_units: 'Trace all procedural units.',
    all_misc_abap_statements: 'Trace miscellaneous ABAP statements.',
    all_internal_table_events: 'Trace internal table events.',
    all_dynpro_events: 'Trace dynpro events.',
    aggregate: 'Aggregate profiling data.',
    explicit_on_off: 'Use explicit on/off trace sections.',
    with_rfc_tracing: 'Enable RFC tracing.',
    all_system_kernel_events: 'Trace system kernel events.',
    sql_trace: 'Enable SQL trace.',
    all_db_events: 'Trace all DB events.',
    max_size_for_trace_file: 'Maximum trace file size.',
    amdp_trace: 'Enable AMDP tracing.',
    max_time_for_tracing: 'Maximum tracing time.',

    target:
      'What the run covers: an object (kind object, name, type) or a package (kind package, name, include_subpackages).',
    kind: 'object: one object, named by name and type. package: one package, named by name.',
    name: RUN_TARGET_NAME,
    type: "Run object type of the object (kind object; required there). FUNC runs the ABAP Unit tests of the module's whole function group.",
    include_subpackages:
      "Whether the run covers the package's subpackages too (kind package; required there).",
    tests:
      'Test classes to run, each named by its global class and its local test class (exactly one of tests and target).',
    container_class: 'Productive class containing tests.',
    test_class: 'Local/unit test class.',
    runner:
      'async (default): starts the run and returns its run_id, whose status and result are read by run_id; suited to long suites. sync (tests only): one request that runs every test class of each container_class and returns the finished result. A target run is async.',
    title: 'Run title shown in ABAP Unit test logs; sent by the async runner.',
    context: 'Run context label; sent by the async runner.',
    scope: 'ABAP Unit test scope flags.',
    own_tests: 'Include own tests.',
    foreign_tests: 'Include foreign tests.',
    add_foreign_tests_as_preview:
      'Preview foreign tests without full inclusion.',
    risk_level: 'Allowed risk levels.',
    harmless: 'Allow harmless tests.',
    dangerous: 'Allow dangerous tests.',
    critical: 'Allow critical tests.',
    duration: 'Allowed duration classes.',
    short: 'Allow short tests.',
    medium: 'Allow medium tests.',
    long: 'Allow long tests.',

    atc_objects:
      'The objects to check; one run may cover several. A package covers what is inside it; an include is checked as the object that owns it: parent_name names the function group of a function include, include the local include of a class.',
    check_variant:
      "ATC check variant. Omitted, the system's own default variant is used.",
    max_findings:
      "Cap on findings the run records (maximumVerdicts). A whole number, at least 1. Absent, SAP's own.",
    wait: 'Hold the request until the checks finish and answer the finding counts. Default false: the run starts and answers a run_id to poll.',
  },
  HandlerWrite: {
    action: 'The operation, required',
    action_words: {
      create: 'create (a new object)',
      update: 'update (write an object under its lock)',
      delete: 'delete (remove an object)',
      delete_check: 'delete_check (whether an object can be deleted)',
      lock: 'lock (lock an object for editing)',
      unlock: 'unlock (release the lock lock_handle names)',
      activate: 'activate (activate one object, or several together)',
      validate: "validate (check a new object's name)",
      binding_types:
        'binding_types (the OData binding types the system offers)',
      activation_status: "activation_status (an activation run's status)",
      activation_results: "activation_results (an activation run's results)",
    },
    pairs: {
      create: 'creates a repository object',
      update: 'writes a repository object under its lock',
      delete: 'deletes a repository object',
      delete_check: 'checks whether a repository object can be deleted',
      lock: 'locks a repository object for editing',
      unlock: 'releases a lock',
      activate: 'activates repository objects',
      validate: "validates a new repository object's name",
      binding_types: 'lists the OData binding types the system offers',
      activation_status: "reads an activation run's status",
      activation_results: "reads an activation run's results",
    },
    lock_handle: 'The handle the lock answered.',
    /** lock_handle's words per action: only the open actions' are said (§12.4). */
    lock_handle_facts: {
      update:
        'update sends its write under it (a class include under the lock of its class; a message class and a message take their own locks and need none).',
      delete:
        'delete empties an include or deletes a type group or a form under it.',
      unlock: 'unlock releases it.',
    },
    transport_request:
      'The transport request the change is recorded in, not a task. Required for a transportable package.',
    package_name: 'The package of the new object.',
    description:
      "The object's description; of a message class its short text, of a message its long text.",
    master_language:
      "Original language of the created object (e.g. EN, DE). Absent, the session language (SAP_LANGUAGE or x-sap-language) is used; with none, SAP's logon language applies.",
    super_package:
      'The package a new package belongs to, which must exist (SAP creates the package with no super package when the named one is missing). Without one the package is top level, which SAP allows for a structure package or a package in software component LOCAL ($ or TEST names, no transport layer); in an ABAP Cloud software component the top level is a structure package (SAP answers TR 462 to any other).',
    package_type: 'Package type of a new package.',
    software_component: 'Software component of a new package.',
    transport_layer: 'Transport layer of a new package.',
    record_changes: 'Record changes of a new package.',
    application_component: 'Application component of a new package.',
    superclass: 'Superclass of the new class.',
    final: 'Mark the new class final.',
    create_protected: 'Protected constructor of the new class.',
    application: 'Application area of a new program.',
    abap_language_version:
      'The form\'s ABAP language version: "cloudDevelopment" for a form printed through the released form API, "standard" otherwise. Absent, SAP\'s default (standard).',
    service_definition_name: 'The service definition a service binding binds.',
    service_name:
      "The binding's service name; at create the binding's name when absent.",
    service_version: "The binding's service version; 0001 when absent.",
    service_binding_version: "The binding's version, for its validation.",
    binding_variant:
      "The binding's variant; at create ODATA_V4_UI when absent.",
    desired_publication_state: "The binding's target publication state.",
    implementation_type: "A behavior definition's implementation type.",
    behavior_definition:
      'The behavior definition a behavior implementation is for.',
    root_entity: 'The CDS root entity of the behavior definition validated.',
    msgtext: 'Message text. May contain placeholders &1 &2 &3 &4 (or &).',
    self_explanatory:
      'Mark the message as self-explanatory (no long text needed).',
    part: "The part written: source (default) the source; metadata an include's or a form's metadata document (source_code); layout a form's XDP (layout); edits unified diffs of the source a part read gave (source_hash, edits). SAP keeps a form's writes only in this order: metadata, layout, source.",
    source_code:
      "The content written: the source, or the whole metadata document for a type written as one, or an include's metadata document with part metadata.",
    ddl_code: 'Complete DDL source code of the table or structure.',
    ddl_source: 'Complete DDL source code of the DDL source.',
    implementation_code:
      'Behavior implementation methods source code. The main source of the behavior pool is written as its class.',
    test_class_source: 'ABAP source of the local test classes of a unit test.',
    data_provider:
      "The service definition the form reads its data from (its leading entity supports #OUTPUT_FORM_DATA_PROVIDER): a form's part source, set in the inactive source.",
    layout:
      "The layout, a whole XDP document (UTF-8): a form's part layout, replacing the form's.",
    data_class:
      'Data class. The value help lists APPL0 (master data), APPL1 (transaction data), APPL2 (organization and customizing) and DDIM, DFACT, DODS; SAP checks the value when the table is activated.',
    size_category: 'Size category, a digit from 0 to 9.',
    buffering: 'Buffering; each field given replaces the stored one.',
    storage_type: 'Storage type.',
    sharing_type: 'Sharing type.',
    load_unit: 'Load unit.',
    translation:
      'Translation value; the translation flags keep their stored values.',
    logging_enabled: 'Whether changes to the table data are logged.',
    is_writable_by_amdp:
      'On the cloud: true allows AMDP writes; activation then needs buffering N, logging off and no replacement object.',
    symbols: 'The text symbols: the whole list; symbols left out are deleted.',
    selections:
      'The selection texts (programs and function groups): the whole list; texts left out are deleted.',
    headings:
      'The list header and four column headers (programs and function groups); a heading given empty or left out is deleted.',
    source_hash:
      'With part edits: the source_hash of the version the diff rests on, as the part read gave it, or as update gave it after a change not yet activated.',
    edits:
      'With part edits: the edits to apply, at least one, each to its own place.',
    object_adt_type:
      'The ADT type code of one object to activate, for a type object_type does not name.',
    objects: 'The objects activated together, each by its ADT type code.',
    object_adt_type_item: "The object's ADT type code.",
    uri: "Optional: the object's ADT URI.",
    preaudit: 'Run pre-audit checks before activation.',
    response_format: 'The format of the list of binding types.',
    with_long_polling:
      'When true, the status read is held by SAP until the activation run ends, and answers its final status.',
  },
  HandlerAbapGit: {
    object_wbkey: "The object's workbench key.",
    object_version: "The object's version.",
    object_uri: "The object's ADT URI.",
    object_type: "The object's ADT type.",
    object_name: "The object's name.",
    object_package_name: "The object's package.",
    object_files: 'The files of the object to commit.',
    file_name: 'Its name.',
    file_path: 'Its path.',
    file_local_state: 'Its local state.',
    file_remote_state: 'Its remote state.',
    person_name: 'The name.',
    person_email: 'The e-mail address.',
    overwrite_type:
      "The object's type, as the list of modified objects answers it.",
    overwrite_name:
      "The object's name, as the list of modified objects answers it.",

    action: 'The operation, required',
    action_words: {
      repos: 'repos (the linked repositories)',
      external_repo: 'external_repo (what a remote repository offers)',
      modified_objects: 'modified_objects (what an import would change)',
      staging: 'staging (what changed)',
      checks: "checks (the repository's connection to its remote)",
      file: 'file (one file of the repository)',
      error_log: "error_log (a run's log)",
      branch_info:
        'branch_info (one remote branch for a package, SAP links and unlinks to answer it)',
      link: 'link (link a package to a remote repository)',
      unlink: "unlink (end a repository's binding to its package)",
      pull: 'pull (import the remote branch)',
      push: 'push (commit and push chosen objects)',
      switch_branch: "switch_branch (switch or create the repository's branch)",
    },
    pairs: {
      repos: 'reads the linked abapGit repositories',
      external_repo: 'checks a remote repository',
      modified_objects: 'reads what an import would change',
      staging: "reads a repository's staging",
      checks: "checks a repository's connection to its remote",
      file: 'reads a repository file',
      error_log: "reads a run's error log",
      branch_info: "reads a remote branch's information",
      link: 'links a package to a remote repository',
      unlink: 'unlinks a repository from its package',
      pull: 'pulls a repository',
      push: 'pushes a commit to a remote branch',
      switch_branch: "switches a repository's branch",
    },
    repository_key:
      'The key of a linked repository, as the repository list answers it; where it is optional, only the repository with this key is listed.',
    package_name:
      'The ABAP package the repository is linked to, or that the call links; where it is optional, only the repository linked to this package is listed.',
    url: 'The remote repository URL over HTTPS, without a user, a password, a query or a fragment.',
    branch:
      'The branch, as the check of the remote repository lists it (for example refs/heads/main).',
    filename:
      'The name, as the read of staged changes lists it (for example zcl_demo.clas.abap).',
    version:
      "Which version of the file: local (the system's) or remote (the remote branch's).",
    app_log_key:
      "The run log key the repository list answers for the repository's last run.",
    transport_request:
      'The transport request that records the objects written.',
    folder_logic:
      "How the repository's folders map to subpackages; omitted, SAP's default.",
    overwrite:
      'The objects the list of modified objects holds, to overwrite with their remote version, each once, by type and name; a name the list holds under two types is refused, within one list or across both: SAP matches by name within each list, so a collision inside one list could take an object not named. SAP selects by name when its job runs, against the list as it stands then: of the objects outside the selection, the remote-only adds and updates are imported, and every other one (changes in the system, remote deletions, objects of other packages) keeps its system state; SAP leaves a package warning with action 5 (delete and re-create) out of every import. Without it the job takes every other listed object.',
    objects:
      'The objects and files to commit, each as the read of staged changes with detail medium answers it.',
    comment: 'The commit message.',
    author:
      "The commit author: name and email (the read of staged changes answers this system's proposal).",
    committer:
      "The committer: name and email (the read of staged changes answers this system's proposal).",
    create:
      'true creates the branch in the remote when it does not exist; false switches to an existing branch only.',
  },
  HandlerScript: {
    ...SCRIPT,
    runs: "The programs to run, at least one, each with script or script_uri and args; they run in parallel, in a script one after another; the answer gives their runs in this order under runs, one program's run in the same form.",
    wait: "Absent or true: the call waits and answers once every run ended, each as it ended (its state, result or error, calls and log); the client's per-tool time limit bounds that wait, and a call cut by it stops its runs. false: the call answers as soon as the runs started, each with its handle; they go on, and each is read by its handle. Not in a script's own call.",
    handle: 'The handle answered when the script started with wait false.',
    action_words: {
      run: 'run: runs the programs of runs',
      stop: 'stop: stops one of the script runs by its handle, or discards one that ended',
      get: 'get: reads one of the script runs by its handle',
      list: "list: lists this session's script runs",
      find: "find: finds the ready scripts and the user's own by words of the task, best first, at most 5 unless max_results says more, each with what it does and its args (query: each word looked for where a word starts in a script's URI, what it does and its purpose; a script's name or URI alone answers that script whole, its args in words, how it works and what it returns; without query, the scripts in catalogue order)",
      run_get: 'run_get: reads one of the background runs by its run_handle',
      run_list: "run_list: lists this session's background runs",
      run_discard:
        'run_discard: discards one of the background runs by its run_handle',
    },
    action: 'The operation, required',
  },

  HandlerBatch: {
    /**
     * The batch rule, stated once (spec §12.6, D10): HandlerBatch's own
     * words; which action may be recorded is the batch table's
     * (`tools/batch-handlers.json`), and no other tool's text says it.
     */
    rule: 'In batch mode a call that can be recorded is answered by a number, its answer read after the batch ends; any other call is refused.',
    number:
      'answers only: one batch number to read (an integer of at least 1); give this or numbers, not both.',
    numbers:
      'answers only: several batch numbers to read, answered in the order given; give this or number, not both.',

    pairs: {
      begin: 'begins recording the calls of the tools that allow it',
      end: 'ends the recording and sends the recorded calls to SAP together',
      answers: "reads each recorded call's answer by its number",
    },

    action_words: {
      begin: 'begin: switch into batch mode',
      end: 'end: send the recorded calls and leave batch mode',
      answers:
        "answers: read the last batch's answers by number (with number or numbers)",
    },
  },
  HandlerGet: {
    package_name: 'Package name.',
    package_names:
      "Several package names (part contents), read together, as GetPackageContents answers them: at detail terse each package's rows under its '# asked' line, else one entry per package, in the order given.",
    max_results:
      'Accepted for compatibility (part contents): every member is answered.',
    include_descriptions:
      "Include each member's description (part contents). The walk's levels are then read as single requests, several at a time, rather than in ADT batch envelopes.",
    class_name: 'Class name.',
    interface_name: 'Interface name.',
    program_name: 'Program name.',
    program:
      'Main program for INCLUDE enhancement bindings; omit to use the context SAP provides.',
    include_name: 'Include name.',
    enhancement_name:
      'Name of the enhancement implementation: a source code plug-in (source, metadata) or a BAdI implementation (metadata).',
    enhancement_spot:
      'Name of the enhancement spot. The classes that implement its BAdI are among the users of the interface of the BAdI.',
    text_object:
      'Text object (TDOBJECT) of a long text, such as VBBK; the other text types set their own.',
    text_name:
      'Text name (TDNAME) of a SAPscript text, or a pattern with * for any characters.',
    text_id:
      "Text ID (TDID): DEF a form's definition, TXT its texts, ST a standard text. Not given: every ID.",
    text_language:
      "SAP's one-character language key (TDSPRAS) as stored. Not given: every language.",
    log_number: 'Log number of an application log (LOGNUMBER).',
    log_object: 'Log object (SLG0), or a pattern with * for any characters.',
    log_subobject: 'Log subobject, or a pattern with *.',
    log_external_id: "A log's external ID (EXTNUMBER), or a pattern with *.",
    log_program: 'Program that wrote the log (ALPROG), or a pattern with *.',
    log_transaction:
      'Transaction code of the log (ALTCODE), or a pattern with *.',
    log_user: 'User who wrote the log (ALUSER), or a pattern with *.',
    log_date_from: 'Logs written on or after this date (ALDATE), YYYYMMDD.',
    log_date_to: 'Logs written on or before this date (ALDATE), YYYYMMDD.',
    log_language:
      "SAP's one-character language key of the message texts (T100). Not given: no texts.",
    log_messages:
      'Default true: each log with its messages. false: the headers alone.',
    variant_name:
      'Variant name, or a pattern with *. Not given: every variant.',
    variant_language:
      "SAP's one-character language key of the variant texts (VARIT). Not given: no texts.",
    variant_values:
      'Default true: each variant with its values. false: the headers alone.',
    type_group_name: 'Type group name, up to 5 characters.',
    adobe_form_name: 'Adobe form name, up to 30 characters.',
    domain_name: 'Domain name.',
    data_element_name: 'Data element name.',
    table_name: 'Table name.',
    structure_name: 'Structure name.',
    table_type_name: 'Table type name.',
    ddl_name: 'DDL source name.',
    function_module_name:
      'Function module name: GROUP|MODULE, its function group first; or the module alone, with function_group_name or without it: then the group the repository search names.',
    function_group_name: 'Function group name.',
    behavior_definition_name: 'Behavior definition name.',
    behavior_implementation_name: 'Behavior implementation name.',
    metadata_extension_name: 'Metadata extension name.',
    service_definition_name: 'Service definition name.',
    service_binding_name: 'Service binding name.',
    transport_number:
      'Transport request or task number (TRANSPORT). A request lists the entries of all its tasks; a task lists its own. With part metadata: the request or task itself.',
    with_long_polling:
      'With part activation_status: when true, the status read is held by SAP until the activation run ends, and answers its final status.',
    response_format: 'Response format for SERVICE_BINDING reads.',
    object_adt_type:
      'ADT type code of the object (object_structure) or of the parent node (node_structure).',
    object_name:
      'Object name (object_structure) or parent name (node_structure); with object_type, the object read, in place of its own name argument (package_name, class_name, …): one of the two, or both naming the same object.',
    node_id: 'Node id to expand (node_structure); the root when absent.',
    with_short_descriptions: 'Include short descriptions (node_structure).',
    object_search_pattern: 'Object name pattern (virtual_folders).',
    preselection: 'Facet preselections (virtual_folders).',
    facet: 'Facet name.',
    values: 'Facet values.',
    facet_order: 'Facet order (virtual_folders).',
    with_versions: 'Include versions (virtual_folders).',
    ignore_short_descriptions:
      'Leave out short descriptions (virtual_folders).',
    include:
      'Include of a CLASS to read in place of its main source, with part source or size: definitions (local definitions), implementations (local types and implementations), macros, testclasses (local test classes). start_line and end_line then count in that include.',
    objects:
      'Enhancement hosts (part enhancements), used instead of a single object.',
    include_nested:
      'With part enhancements, also read nested program or function group includes. Those of function modules are left out: read each by the name of its include: L, the name of the group, U and the number of the module.',
    max_includes:
      'With include_nested true, the number of nested includes to read. Use 0 to read none.',
    detailed:
      'With part enhancements, select full detail when detail is omitted.',

    coded_part_words:
      'object_structure (the repository tree of an object, such as a CDS view: its nodes and theirs; object_adt_type*, object_name*), node_structure (object_adt_type*, object_name*, node_id, with_short_descriptions)',
    folder_part_words:
      'virtual_folders (object_search_pattern, preselection, facet_order, with_versions, ignore_short_descriptions).',

    text_parts:
      'The text elements parts to read: symbols, selections, headings',
    text_parts_class: '; a class has symbols only',
    text_parts_default: '. Default: every part of the object.',
    text_parts_language:
      " A program's text elements are read in its original language.",
    function_group_of_module:
      "For a function module, its group, beside the module's name.",
    run_id_lead: 'Run id:',
    run_id_unit: ' a unit test run or',
    run_id_activation:
      ' an activation run (parts activation_status, activation_results).',
    named_parts: {
      source: 'source (the source alone)',
      metadata: 'metadata (the ADT metadata document alone)',
      urls: 'urls (the service and preview URLs)',
      contents: 'contents (the objects a package holds)',
      fields:
        'fields (the full field list of a table or structure, includes and appends resolved, one call)',
      layout: 'layout (the XDP of an Adobe form, null when it has none)',
      schema: 'schema (the XSD of the data provider of an Adobe form)',
    },
    part_lead: 'The part to read:',
    part_each:
      '; each object type answers the parts it has, and a part outside them is answered with the list of its parts.',
    part_coded: 'Three parts read the repository by ADT address:',
    part_activation:
      'Two parts read an activation run by run_id*: activation_status (its status) and activation_results (the messages it produced).',
    part_size:
      'Size returns the source address, bytes, lines, source_hash and etag without its text.',
    part_absent_sourceless:
      'Absent: the object itself — its source, or its metadata for a type with no source.',
    part_action_log:
      'action_log: the events of a request or task, its objects added and taken out among them.',
    part_enhancements:
      'enhancements: active plug-in bindings; supports multiple hosts and nested includes.',
    part_enhancements_class:
      ' A class enhancement (ENHO/XH) is not listed: it is among the users of the class.',
    part_main_programs: "main_programs: the include's main programs.",
    part_draft:
      'draft: whether each part of the object holds an unactivated change, and whose.',
  },
  /**
   * HandlerRead's own words (spec §12, T16): its own fields beside the
   * shared ones, each prefixed where it builds by the parts that take it.
   */
  HandlerRead: {
    part: 'The part of the object to read; each type answers the parts it has, and a part outside them is answered with the list of its parts. Absent: the object itself, its source, or its metadata for a type with no source.',
    object_name:
      'For a message, its number; for an application log, the log number; for a transport, the request or task number; for a SAPscript text, the text name or a pattern with *; for a program variant, the variant or a pattern with *; for a runtime profile, the trace id or URI the traces part lists.',
    object_adt_type:
      'ADT type code of the object whose repository tree is read.',
    objects: 'Enhancement hosts, read instead of one object.',
    include_nested:
      'Also read nested program or function group includes. Those of function modules are left out: read each by the name of its include: L, the name of the group, U and the number of the module.',
    max_includes:
      'With include_nested true, the number of nested includes to read. Use 0 to read none.',
    detailed: 'Select full detail when detail is omitted.',
    outline_view:
      'Outline view. Without a filter or page size, defaults to kinds (counts by type and include). With a filter or page size, defaults to index (element names and source addresses or refs where available). Parts includes element interfaces.',
    element_types: 'Index or parts view: keep these ADT element types.',
    element_name:
      'Index or parts view: exact element name or a * mask, case ignored.',
    element_parent:
      'Index or parts view: keep children of this enclosing element name, case ignored.',
    source_of:
      'Parts view: ADT element types whose source comes with the elements.',
    limit_outline: 'Index view:',
    offset_outline:
      'Index view, with limit: use next_offset from the previous page with the same filters.',
    limit_trace: 'A trace view in mode raw: the items cut to this many.',
    offset_trace:
      "A trace view in mode raw, with limit: next_offset of a page is the next page's offset with the same filters.",
    mode: '"raw" returns the parsed trace view as it is (default); entry_name, limit and offset cut its items. "analyze" returns a compact summary instead — totals plus the top-ranked entries; top counts its entries, absent every row, ranked.',
    with_system_events: 'Include system events in the view.',
    entry_id: 'Mode raw: one statement or database access, by its id.',
    with_details: 'Mode raw: include the detailed payload.',
    auto_drill_down_threshold: 'Mode raw: the auto drill-down threshold.',
    entry_name: PROFILE_NAME_FILTER,
    unit_name_bare: "With read: the unit's name.",
    unit_name_lead: 'With a read that names its unit',
    unit_name_module:
      ' (a function module read of a FUNCTION_MODULE: its object_name, the same name optional here)',
    unit_name_tail: ": the unit's name",
    program_include:
      'With an event read: the include list names the event under, for a name found in several includes.',
    start_line:
      'First line to read, from 1. With targets counted from the element (1 its first line); with read the include line, as list gives it; for the source, its line. Without it, from the first line.',
    end_line:
      'Last line to read, included, in the numbering start_line uses. Without it, to the last line.',
    content_uri:
      "Content address from the object's version history on the connected system.",
    content_uri_from:
      "Content address of the old version from the object's version history on the connected system.",
    content_uri_to:
      "Content address of the new version from the object's version history on the connected system.",
    parts_lead: 'The text elements parts to read',
  },
  HandlerDelete: {
    package_name: 'ABAP package name.',
    class_name: 'ABAP class name.',
    program_name: 'ABAP program name.',
    domain_name: 'ABAP domain name.',
    function_module_name: 'ABAP function module name.',
    function_group_name: 'ABAP function group name.',
    ddl_name: 'DDL source name (CDS view, AMDP table function, etc.).',
    transport_request:
      'Transport request id, sent with the deletion (or the include write).',
    table_name: 'Table name.',
    structure_name: 'Structure name.',
    data_element_name: 'Data element name.',
    interface_name: 'Interface name.',
    include_name: 'Include name.',
    type_group_name: 'Type group name, up to 5 characters.',
    adobe_form_name: 'Adobe form name, up to 30 characters.',
    table_type_name: 'Table type name.',
    service_definition_name: 'Service definition name.',
    service_binding_name: 'Service binding name.',
    behavior_definition_name: 'Behavior definition name.',
    behavior_implementation_name: 'Behavior implementation name.',
    metadata_extension_name: 'Metadata extension name.',

    lock_handle_include:
      'The lock handle of the class, for a class include or a unit test: the include is written empty under it.',
    lock_handle_type_group:
      ' The lock handle of the type group (TYPE_GROUP): it is deleted under it.',
    lock_handle_form:
      ' The lock handle of the Adobe form (ADOBE_FORM): it is deleted under it.',
  },
  HandlerFeed: {
    action: 'The read',
    feed_type: 'Which runtime feed to list; the ABAP short dumps when omitted.',
    user: 'Entries of this user.',
    runtime_error: 'Dumps whose runtime error contains this text, in any case.',
    exception: 'Dumps whose exception class contains this text, in any case.',
    object_name:
      'Dumps whose terminated object name contains this text, in any case.',
    package: 'Dumps whose object package contains this text, in any case.',
    component:
      'Dumps whose application component contains this text, in any case.',
    service:
      'Gateway errors of this service (its technical name), exact match. Gateway errors only.',
    from: 'Start of time range (YYYYMMDDHHMMSS, UTC). The gateway_errors feed ignores it and serves only its newest errors: where they do not reach from, the errors are read from the log tables /IWFND/SU_ERRLOG and /IWBEP/SU_ERRLOG when the table lists allow them (# route sql), else the answer says first it is partial (# partial).',
    to: "End of time range (YYYYMMDDHHMMSS), inclusive: the page holds the entries up to that second; a previous answer's next_to is the next page's to, and that page starts at the boundary second, inclusive.",
    link: "The link of a dump or Gateway error, as a feed page gives it: a dump's dump_id or URI, or a Gateway error's link. Or give opid with detail_kind (at detail full).",
    opid: "A Gateway error's opid, as a feed page gives it: with detail_kind, that error's detail.",
    detail_kind:
      "The Gateway error's detail_kind, as a feed page gives it. Required with opid.",
    dump_view:
      'For a dump: "summary" — runtime error, exception, terminated program, time, user and termination position; "default" (default) — that summary and the parsed dump; "formatted" — the dump as formatted text: without dump_sections the summary and the index of its sections, with dump_sections those sections.',
    dump_sections:
      'With dump_view "formatted": the sections to read — their indexes, as the formatted view without dump_sections numbers them — or "all" for the whole text (it runs to hundreds of kilobytes).',

    feed_action_words: {
      list: 'list (one page of a feed, at most 100 entries, 100 when top is absent)',
      view: 'view (one dump or Gateway error, by its link)',
    },
    feed_pairs: {
      list: 'lists one page of the dumps, system messages or SAP Gateway errors, newest first',
      view: 'reads one dump or Gateway error by its link from a feed page',
    },
  },
  HandlerServiceBindingListTypes: {
    response_format: 'Response format for protocol types list.',
  },
  HandlerTransport: {
    /** The `action` field's lead; each open action's words follow. */
    action: 'The write',
    action_words: {
      create_request:
        'create_request (a transport request with its first task)',
      create_task: 'create_task (one more task under a request)',
      add_object: 'add_object (record an existing object on a task)',
      remove_object: "remove_object (take an object's entry off a task)",
      move_objects: 'move_objects (entries from one task to another)',
      sort_and_compress:
        "sort_and_compress (sort a task's entries and merge its duplicates)",
    },
    description: "The new request's description.",
    transport_type: 'The kind of request; a workbench request when omitted.',
    target_system: "The request's target system id.",
    owner:
      "The new request's owner, an SAP user id; the current user when omitted.",
    transport_number:
      "The number of the transport worked on: the request a new task goes under, never a task's; else the task that holds the entries.",
    target_user: "The new task's owner, an SAP user id; none is assumed.",
    task_type:
      "The task's type: S development/correction (when omitted), R repair, X unclassified, which takes no objects on premise.",
    object_type:
      'The object-directory (TADIR) type of the entry, not an ADT type code.',
    position:
      "The position of the object's entry in the task's object list, as HandlerRead with object_type TRANSPORT and this transport_number as object_name lists it. SAP accepts a removal whose object and position match no entry and removes nothing: the task's objects read afterwards show the result.",
    pgmid: "The program id; R3TR, a workbench object's, when omitted.",
    target_number: 'The number of the task the entries move to.',
    objects:
      'The entries to move, at least one, each with object_name, object_type, position (in the task they leave) and an optional pgmid.',
    /** An entry of `objects`. */
    entry: {
      object_name: 'The exact name of the object.',
      object_type:
        'The object-directory (TADIR) type of the entry, not an ADT type code.',
      position:
        "The position of the object's entry in the task's object list, as HandlerRead with object_type TRANSPORT and the task as object_name lists it.",
      pgmid: "The program id; R3TR, a workbench object's, when omitted.",
    },
    transport_pairs: {
      create_request:
        'creates a workbench or customizing transport with its first task, of the type asked',
      create_task:
        'creates a task of the type asked under an existing transport, owned by the SAP user named',
      add_object:
        "adds an existing ABAP object to a transport task, so it travels with the task's transport",
      remove_object:
        "removes a named object from a transport task, at its position among the task's objects",
      move_objects:
        'moves objects from one transport task to another, each at its position in the task it leaves',
      sort_and_compress:
        'sorts the objects of a transport task and merges its duplicates',
    },
  },
  HandlerValidate: {
    object_name:
      'Required object name; a function module is named GROUP|MODULE.',
    package_name:
      'Package of the object to validate; object_type says which types require it.',
    super_package: 'Super package of the package to validate (PACKAGE).',
    superclass: 'Superclass of the class to validate (CLASS).',
    description:
      'Object description used during validation; object_type says which types require it.',
    behavior_definition:
      'Behavior definition the behavior implementation is for (BEHAVIOR_IMPLEMENTATION).',
    root_entity:
      'CDS root entity of the behavior definition to validate. Required for BEHAVIOR_DEFINITION.',
    implementation_type:
      'Implementation type of the behavior definition to validate (Managed, Unmanaged, Abstract or Projection). Required for BEHAVIOR_DEFINITION.',
    service_definition_name:
      'Required when object_type=SERVICE_BINDING. Service definition paired with the binding.',
    service_binding_version:
      'Optional service binding version for SERVICE_BINDING.',

    object_name_service_binding:
      ' For SERVICE_BINDING, the service binding name.',
  },
  HandlerLock: {
    action:
      'lock (default): lock the object for editing; unlock: release the lock lock_handle names.',
    lock_handle: 'unlock: the lock handle the lock gave.',
    super_package:
      "PACKAGE: accepted for compatibility; the lock uses the package's name.",
    function_group_name:
      'FUNCTION_INCLUDE: the function group of the include. Required with it.',
    object_name:
      'Object name. A function module is named GROUP|MODULE, its function group first, or alone: then the group the repository search names; a function include by the include alone, its function group in function_group_name.',

    pool: 'A behavior implementation is locked by the lock of its class.',
  },
  HandlerGetData: {
    object_name: 'The table or CDS view read, all columns.',
    object_name_beside_sql:
      'Without sql_query: the table or CDS view read, all columns.',
    max_rows:
      'Most records to read, required. SAP refuses 0, and the largest count it accepts is 2147483646.',
    sql_query:
      'ABAP SQL SELECT naming the columns, conditions and order to read.',
    sql_only_query: 'ABAP SQL SELECT to read.',
  },
  HandlerDebug: {
    action: 'The one request',
    /** How the action enum names each kind's actions. */
    kinds: {
      abap: 'abap',
      amdp: 'amdp',
      either: 'either kind',
      batch: 'the debugger batch, while the debuggee is held',
    },
    kind: 'abap works with the ABAP debugger; amdp with the AMDP debugger of SQLScript methods.',
    request_user:
      'abap, user mode: the SAP user whose requests the breakpoints and the listener catch; the connected SAP user when omitted. The first abap call of a debug state fixes it.',
    debugging_mode:
      "abap: user (when omitted) catches every request of the request user; terminal catches the requests that carry this debug state's terminal_id and ide_id. The first abap call of a debug state fixes it.",
    hold_seconds:
      'How long SAP holds the listen, in seconds; SAP answers at a catch or when the hold ends. Start the code to catch by a call of its own while the listen holds.',
    take_over:
      "true displaces what another holds: a debugger listening for the same user, or an AMDP session of this user left behind; false, or omitted, answers SAP's refusal.",
    debuggee_id:
      'The debuggee: the debuggee_id of an ABAP catch, or the debuggee id of an AMDP break event.',
    server: "The debuggee's application server, as the ABAP catch named it.",
    settings: 'The debugger settings sent; a field left out keeps its value.',
    system_debugging:
      'Steps into system programs and stops at breakpoints there.',
    update_debugging: 'Debugs update tasks.',
    create_exception_object:
      'Creates the exception object even where a CATCH does not ask for it.',
    background_rfc: 'Debugs background RFC calls.',
    shared_object_debugging: 'Debugs shared objects.',
    line: 'The line in the object source.',
    position: "The frame's position in the stack.",
    breakpoints:
      'abap: a line (object_type, object_name and line), an exception class, an ABAP statement or a message; a line breakpoint may carry a condition. amdp: object_name (the class) and line of each; an empty list clears them.',
    exception_class: 'Stops where an exception of this class is raised.',
    statement: 'Stops at every ABAP statement of this keyword.',
    message: 'Stops where this message is sent: message class, number, type.',
    breakpoint_condition:
      'A line breakpoint only: stops only when this ABAP condition holds.',
    sync_scope:
      'abap: full replaces every breakpoint of the set; partial replaces those of the objects in sync_objects and takes line breakpoints.',
    sync_objects:
      'abap, sync_scope partial: the ADT URIs of the objects whose breakpoints are replaced.',
    breakpoint_id: 'The id SAP gave the breakpoint.',
    variable_name:
      'The variable: the one watched, the one set, or the AMDP table variable read.',
    condition: 'The ABAP condition the watchpoint stops on.',
    watchpoint_id: 'The id SAP gave the watchpoint.',
    names: 'The variables read, at least one.',
    parents: 'The ids whose members are read; @ROOT, the scopes, when omitted.',
    value: 'The new value.',
    query: 'A SELECT over the table variable; every column when omitted.',
    row_number: 'How many rows SAP answers, at least 1; SAP requires it.',
    number: 'One batch number to read, at least 1.',
    numbers:
      'Several batch numbers to read, each at least 1, answered in the order given.',

    pairs: {
      check_listener:
        "checks whether another debugger holds this identity's debugging",
      listen: 'listens for an ABAP debuggee',
      stop_listener: 'stops the ABAP listener',
      attach: 'attaches an ABAP debuggee',
      detach_debugger: 'detaches the debugger from the debuggee',
      terminate_debuggee: 'terminates the ABAP debuggee',
      terminate_debugger: 'terminates the debugger',
      set_debugger_settings: 'sets the debugger settings',
      start: 'starts an AMDP debug session',
      get_events: "gets the AMDP session's events",
      stop: 'stops the AMDP debug session',
      delete_debuggee: 'deletes an AMDP debuggee',
      end: 'ends the debug state',
      step_into: 'steps into the call where the debuggee stands',
      step_over: 'steps over a statement',
      step_return: 'steps out of the current call',
      step_continue: 'continues the debuggee to its next break',
      step_run_to_line: 'runs to a source position',
      step_jump_to_line: 'jumps to a source position',
      set_stack_position: 'sets the stack frame whose variables are read',
      set_breakpoints: 'sets the ABAP breakpoints of this debugging identity',
      sync_breakpoints: 'syncs the ABAP or AMDP breakpoints',
      list_breakpoints: 'lists the ABAP breakpoints placed',
      delete_breakpoint: 'deletes an ABAP breakpoint',
      create_watchpoint: 'creates a watchpoint on a variable',
      list_watchpoints: 'lists the watchpoints',
      delete_watchpoint: 'deletes a watchpoint',
      get_stack: "gets the debuggee's call stack",
      get_variables: 'gets variables by name',
      get_child_variables: "gets a variable's members",
      get_memory_sizes: "gets the debuggee's memory sizes",
      create_memory_snapshot: 'creates a memory snapshot',
      set_variable_value: "sets a variable's value",
      get_data_preview: "gets an AMDP table variable's records",
      batch_begin: 'begins recording the debugger calls at a stopped debuggee',
      batch_end:
        'ends the recording and sends the recorded debugger calls together',
      batch_answers:
        "reads each recorded debugger call's outcome by its number",
    },
  },

  HandlerVersionHistoryActions: {
    targets: {
      list: {
        purpose: 'List an object’s historical versions.',
        requires: 'Give object_type and object_name.',
      },
      source: {
        purpose: 'Read one historical version by its content URI.',
        requires: 'Give object_type and content_uri.',
      },
      diff: {
        purpose: 'Compare two historical versions by their content URIs.',
        requires: 'Give object_type, content_uri_from and content_uri_to.',
      },
    },
    kind: 'Repository kind.',
    kind_enhancement: 'The list reads an enhancement as a source code plug-in.',
    kind_class_includes:
      'Read the versions of class-enhancement includes as include.',
    kind_content: 'For content reads, use the kind named in the list.',
    statement:
      'Lists an object’s historical versions, reads one version or compares two versions.',
  },

  HandlerSession: {
    pairs: {
      leftover_list:
        "lists the SAP sessions of this server's destination that an ended server process left behind, which may still hold locks",
      leftover_logoff:
        'logs off a leftover SAP session by its handle, releasing every lock it holds and deleting its record',
      open: 'opens a long session on this server',
      close: 'closes a long session',
    },
    handle: 'The handle of a leftover session, as the list answers it.',
    action_words: {
      leftover_list:
        'leftover_list: list the SAP sessions an ended server process left behind.',
      leftover_logoff:
        'leftover_logoff: log off the leftover session the handle names.',
      open: 'open: open a long session and answer its state_handle.',
      close:
        'close: close the long session the state_handle names (its script runs stopped); refused while it holds a lock, which is released first.',
    },
  },

  HandlerHelp: {
    pairs: {
      find_tool:
        "finds the tools this server serves by task, object or a few words of the task, with each tool's purpose and tool hint, and a script-only tool's call",
      find_guide:
        'finds the guidance for a multi-step task — tool hints, workarounds and ready library scripts this server offers — from words of the task',
      read_guide:
        "reads one guide page this server offers: a tool hint, a workaround, a library catalog, a script-only tool's schema or the user's own guide",
      use_profile:
        'switches the tools you are served to one named tool profile (a kind of work): the tools of that profile become available and the others of this server are hidden, within what the configuration allows, and answers the tools served now',
    },
    action: 'What to do',
    action_words: {
      find_tool:
        'find_tool: find tools by task, object or words of the task (query: matched in a tool’s name, keywords, purpose, advice or modes, else in the tasks the tools are for)',
      find_guide:
        'find_guide: find guide pages by words of the task (query: every word must occur in a page’s URI or description, or an own guide’s name or description; case does not matter)',
      read_guide: 'read_guide: read one guide page by its uri',
      use_profile:
        'use_profile: switch to the tool profile the user named; agree one with the user first when none is named',
    },
    task: 'What the tool does.',
    object: 'What the tool works on.',
    // Each finder named only where it is open: a closed action is never named.
    uri: "The page to read: a guide page's uri.",
    uri_facts: {
      find_tool: "find_tool answers a tool's schema_uri.",
      find_guide: "find_guide answers a page's uri.",
    },
    name: 'The tool profile to switch to.',
  },

  HandlerResource: {
    pairs: {
      read: "reads a resource's text and metadata, whole or a part of it",
      write: 'writes text to a resource for later retrieval by its URI',
      list: 'lists the resources this caller reaches, each with its description',
      discard: 'discards a resource this caller reaches',
    },
    action: 'What to do',
    action_words: {
      read: 'read: one resource by its uri, whole or a part',
      write: 'write: a new resource of text; the answer gives its uri',
      list: "list: the resources this caller reaches (query: every word must occur in a resource's URI or description; case does not matter)",
      discard: 'discard: one resource by its uri',
    },
    uri: "The resource's URI, or another URI the server's store reads.",
    uri_facts: {
      write: 'write answers it.',
      list: 'list answers it.',
    },
    text: 'The text to store. A change is written as a new copy with a URI of its own.',
    mime_type: 'The MIME type of the text.',
    description:
      "A short summary of what the resource holds, such as an object or a part of it, in one line; shown in the listing. For a kind script whose text has a typed header (@script) it is ignored: the header's interface line is the description.",
    kind_default: 'transfer where not given.',
    scope: 'Where the resource is kept; absent, the server chooses.',
    outline:
      'true: the outline of the resource (its parts and their sizes) instead of its text; given alone.',
    path: "Of a JSON resource, the member to answer: keys, and a list item's place from 0, in order.",
    where:
      'Of the list at path (or the root), keeps the items whose field matches.',
    where_field: "The items' field to compare.",
    where_equals: 'Keeps the items whose field equals one of these.',
    where_contains:
      'Keeps the items whose field is text holding this, case ignored.',
    from: 'The first item (of a list, after where) or line (of a text) to answer, from 1.',
    to: 'The last item or line to answer, included.',
  },

  HandlerTest: {
    action: 'The check or test run',
    action_words: {
      syntax: 'syntax (check the syntax of an object)',
      unit_status: 'unit_status (the status of an ABAP Unit run)',
      unit_result: 'unit_result (the result of an ABAP Unit run)',
      cds_status: 'cds_status (the status of a CDS unit test run)',
      cds_result: 'cds_result (the result of a CDS unit test run)',
      atc_status: 'atc_status (the status of an ATC run)',
      atc_findings: 'atc_findings (the findings of an ATC run)',
      atc_results: 'atc_results (the stored ATC results)',
      atc_result: 'atc_result (one stored ATC result)',
    },
    pairs: {
      syntax: 'checks the syntax of a repository object',
      unit_status: 'reads the status of an ABAP Unit test run by its id',
      unit_result: 'reads the result of an ABAP Unit test run by its id',
      cds_status: 'reads the status of a CDS unit test run by its id',
      cds_result: 'reads the result of a CDS unit test run by its id',
      atc_status: 'reads the status of an ATC run',
      atc_findings: "reads an ATC run's findings",
      atc_results: 'reads the stored ATC results',
      atc_result: 'reads one stored ATC result with its findings',
    },
    source_code:
      'Source to check instead of the saved one; nothing is saved. A type whose check reads only the saved source refuses it.',
    with_long_polling: 'Use long polling while waiting for completion.',
    with_navigation_uris: 'Include ADT navigation URIs in the result payload.',
    format: 'Result format.',

    worklist_id: 'The worklist identifier an ATC run answered.',
    created_by: 'Whose results: a user name, or * for every user.',
    central_only: 'true lists central results only.',
    age_min: 'Youngest age to list, in days.',
    age_max: 'Oldest age to list, in days.',
    display_id: 'The display ID of a stored ATC result.',
  },
};

/**
 * The purposes of the compact tools that once took a full tool's: one
 * sentence of the function each, as `purpose` mints it.
 */
export const PURPOSE_TEXTS = {
  HandlerScript: {
    run: "runs JavaScript programs in QuickJS with access to the session's MCP tools, in parallel, until each has ended",
    stop: "stops one of this session's script runs by its handle",
    get: "reads one of this session's script runs by its handle, with its state and result",
    list: "lists this session's script runs",
    find: "finds the ready scripts and the user's own for the words of a task, each with what it does and its args",
    run_get:
      "reads one of this session's background runs by its run_handle, with the answer of one that has ended",
    run_list:
      "lists this session's background runs, running, finished and cancelled",
    run_discard:
      "discards one of this session's background runs by its run_handle: a running read is cancelled and its session logged off, the answer of one that has ended deleted",
  },
  HandlerServiceBindingListTypes:
    'Lists the service binding types the system offers, such as OData V2 and OData V4, in the format asked.',
};

/**
 * The purposes of the tools that route on `object_type`: what the tool does
 * to a repository object, never which types it takes — the types are the
 * schema's enum. A member whose call does something other than its verb
 * says so in `OBJECT_TYPE_TEXTS`.
 */
export const ROUTED_PURPOSE_TEXTS = {
  HandlerCreate: 'Creates a repository object of the type object_type names.',
  HandlerGet:
    'reads a repository object of the type object_type names, or the part of it asked',
  HandlerGetDraft:
    'reads whether a repository object holds an unactivated change, and whose',
  HandlerGetStructure: "reads a repository object's tree",
  HandlerGetNode: 'reads a repository browser node',
  HandlerGetFolders: 'reads virtual folders',
  HandlerGetActivationStatus: "reads an activation run's status",
  HandlerGetActivationResults: "reads an activation run's results",
  HandlerGetBindings:
    'reads the active enhancement bindings of a repository object',
  HandlerGetPartial:
    'Reads the structure of a source object, chosen elements of it, or a chosen range of it.',
  HandlerReadOutline:
    'reads the outline of a source object, or chosen elements of it',
  HandlerReadVersions:
    "reads an object's historical versions, one of them, or the difference of two",
  HandlerReadTraces: 'lists the ABAP profiler traces recorded in the system',
  HandlerReadTraceView: 'reads or analyzes a view of a profiler trace',
  HandlerUpdate: 'Updates a repository object of the type object_type names.',
  HandlerUpdatePartial:
    'Updates part of a source object under the lock object_type names, by a unified diff relative to the part or to the whole source it lies in.',
  HandlerDelete: 'Deletes a repository object of the type object_type names.',
  HandlerDeletionCheck:
    'Checks whether a repository object of the type object_type names can be deleted.',
  HandlerLock: 'a repository object of the type object_type names for editing',
  HandlerValidate:
    'Validates the name of a new repository object of the type object_type names.',
  HandlerActivate:
    'Activates a repository object of the type object_type names, another object by its ADT type, or several objects together.',
} as const;

/**
 * Each routed tool's `object_type` words: `base`, then a sentence for each
 * offered member whose call does something its verb does not say. A
 * member's sentence is shown only where the member is offered.
 */
export const OBJECT_TYPE_TEXTS = {
  HandlerGet: {
    base: 'ABAP object type.',
    facts: {
      SERVICE_BINDING:
        'SERVICE_BINDING reads the binding definition, metadata and URLs, not source code.',
      CDS_UNIT_TEST: "CDS_UNIT_TEST reads a CDS unit test run's result.",
      UNIT_TEST: "UNIT_TEST reads an ABAP Unit run's result.",
    },
  },
  HandlerCreate: { base: 'ABAP object type.', facts: {} },
  HandlerUpdate: {
    base: 'ABAP object type.',
    facts: {
      SERVICE_BINDING: 'SERVICE_BINDING publishes or unpublishes the binding.',
      MESSAGE_CLASS:
        'MESSAGE_CLASS updates its description under a lock of its own.',
      MESSAGE_CLASS_MESSAGE:
        'MESSAGE_CLASS_MESSAGE updates one message under locks of its own, creating it when the message class lacks it.',
    },
  },
  HandlerDelete: {
    base: 'Object type.',
    facts: {
      CDS_UNIT_TEST:
        "CDS_UNIT_TEST deletes the CDS view's global test class whole.",
      MESSAGE_CLASS: 'MESSAGE_CLASS deletes its messages with it.',
    },
  },
  HandlerDeletionCheck: {
    base: 'Object type.',
    facts: {
      CDS_UNIT_TEST: "CDS_UNIT_TEST checks the CDS view's global test class.",
      MESSAGE_CLASS: 'MESSAGE_CLASS checks it with all its messages.',
    },
  },
  HandlerValidate: {
    base: 'Type of the new object whose name is validated.',
    facts: {
      FUNCTION_MODULE: 'FUNCTION_MODULE requires description.',
      BEHAVIOR_DEFINITION:
        'BEHAVIOR_DEFINITION requires package_name and description.',
      BEHAVIOR_IMPLEMENTATION: 'BEHAVIOR_IMPLEMENTATION requires package_name.',
      METADATA_EXTENSION:
        'METADATA_EXTENSION requires package_name and description.',
      SERVICE_BINDING: 'SERVICE_BINDING requires package_name.',
    },
  },
  HandlerLock: { base: 'Object type.', facts: {} },
  HandlerGetPartial: {
    base: 'ABAP object type. For a function module outline, browse its function group.',
    facts: {
      CLASS:
        'CLASS: its structure (interfaces, attributes, methods, events, types, macros, local classes), chosen elements, its methods listed, its definition or one method by name.',
      INTERFACE:
        'INTERFACE: its structure (types, attributes, methods, events) or chosen elements.',
      PROGRAM:
        'PROGRAM: its structure (includes, data, types, forms, events, local classes, macros, screens), chosen elements, its events or forms listed, its main source or one event or form by name.',
      INCLUDE:
        'INCLUDE: the structure of the program or function group it belongs to, or its chosen elements.',
      FUNCTION_GROUP:
        'FUNCTION_GROUP: its structure (function modules, includes, data, forms, dialog modules, screens) or chosen elements.',
      FUNCTION_MODULE:
        'FUNCTION_MODULE: its source code or a range of it, or its parameters.',
    },
  },
  HandlerUpdatePartial: {
    base: 'The type whose lock the write runs under.',
    facts: {
      CLASS:
        'CLASS: a class or its local includes, under the lock of the class.',
      FUNCTION_GROUP:
        'FUNCTION_GROUP: an include of the group, under the lock of that include, locked as FUNCTION_INCLUDE.',
    },
  },
} satisfies Record<string, ObjectTypeTexts>;

/** A routed tool's `object_type` words. */
interface ObjectTypeTexts {
  readonly base: string;
  readonly facts: Readonly<Record<string, string>>;
}

/** `tool`'s `object_type` words for the `members` it offers. */
export function objectTypeText(
  tool: keyof typeof OBJECT_TYPE_TEXTS,
  members: readonly string[],
): string {
  const texts: ObjectTypeTexts = OBJECT_TYPE_TEXTS[tool];
  const facts = members.flatMap((member) => {
    const fact = texts.facts[member];
    return fact === undefined ? [] : [fact];
  });
  return [texts.base, ...facts].join(' ');
}

/**
 * The notes of compact's script runs, in compact's words: what a program
 * may call, saved runs, long runs and large results.
 */
export const SCRIPT_NOTE_TEXTS = {
  callable:
    "In the program, mcp.call(name, args) calls a tool and resolves to its result. The session-bound tools (long and leftover sessions, the debugger batch), the background-run tools and the script tools stay outside the program; it may start a script and wait for it, down to the server's nesting depth.",
  savedRun:
    'Where the resource tools are available, a program that may run again is better saved once as a script and run by its uri as script_uri than sent again through the context; args carry what changes between runs.',
  longRun:
    "A call that waits ends with the run. The client's per-tool time limit bounds that wait, and a call cut by it stops its run; work larger than that limit is split into runs (by root, package or objects) that each fit.",
  largeAnswer:
    "A result above the server's size limit comes as data_stored (the uris of session resources, plus its summary when the script answered one); where storing fails it comes whole, with a warning.",
  leftoverLogoffMark:
    "Each session's logoff is written-unanswered when its ended process wrote the logoff before SAP's answer arrived, so SAP has very probably ended it, and unwritten otherwise.",
};

/**
 * The use cases (spec §7): ready advice for a typical task, grouped like
 * the script library — `mcp-abap://guide/usecase/<group>/<name>`. Each says
 * which library script to start with, how to compose scripts, what to read
 * next with which tools — a step names the tools it takes; a tool hint
 * gives the method of its object class, never the choice (owner,
 * 2026-12-16) — and how to shape the answer; it links to the tool
 * hints and workarounds it builds on instead of repeating them. Nothing
 * here is about any one task or object.
 */
import type { Page, Step } from './pages.js';
import {
  ABAP_WRITES,
  ACTIVATE_GROUP,
  ACTIVATE_SRVB,
  ATC_FINDINGS,
  ATC_RESULT,
  ATC_RESULTS,
  ATC_RUN,
  ATC_STATUS,
  ATTACH,
  BINDING_TYPES,
  BINDING_URLS,
  BREAKPOINTS,
  CDS_AND_BEHAVIOR_WRITES,
  CHECK_FUNCTION_GROUP,
  CLASS_DEFINITION,
  CLASS_OUTLINE,
  CREATE_BDEF,
  CREATE_BEHAVIOR_POOL,
  CREATE_DDL,
  CREATE_SRVB,
  CREATE_SRVD,
  CREATE_TABLE,
  DEBUG_END,
  DEBUG_STEP,
  DEBUG_WAIT,
  DICTIONARY_WRITES,
  DUMP,
  DUMPS,
  ENHANCEMENT_BINDINGS,
  ENHANCEMENT_SOURCE,
  ENHANCEMENT_SPOT,
  EVENT_BODY,
  FORM_BODY,
  FUNCTION_GROUP_INCLUDES,
  FUNCTION_GROUP_OUTLINE,
  FUNCTION_MODULE_BODY,
  FUNCTION_MODULE_SIGNATURE,
  FUNCTION_MODULE_UNIT_TEST,
  GET_SCRIPT_RUN,
  LIST_CLASS_METHODS,
  LIST_EVENTS,
  LIST_FORMS,
  LIST_RESOURCES,
  LISTEN,
  LOCK,
  LOCK_BDEF,
  LOCK_CLASS,
  LOCK_DDL,
  LOCK_SRVB,
  LOCK_SRVD,
  LOCK_TABLE,
  MAIN_PROGRAMS,
  METHOD_BODY,
  METHOD_SIGNATURE,
  PACKAGE_CONTENTS,
  PROFILE_SCHEDULE,
  PROGRAM_INCLUDES,
  PROGRAM_OUTLINE,
  PROGRAM_TEXTS,
  PROGRAM_UNIT_TEST,
  PUBLISH_SRVB,
  READ_BDEF,
  READ_CLASS,
  READ_DDL,
  READ_DICTIONARY,
  READ_FUNCTION_INCLUDE,
  READ_FUNCTION_MODULE,
  READ_INCLUDE,
  READ_INTERFACE,
  READ_PROGRAM,
  READ_RESOURCE,
  READ_SRVB,
  READ_SRVD,
  RUN_ANY,
  RUN_CLASS,
  RUN_PROGRAM,
  RUN_SCRIPT,
  SEARCH_OBJECT,
  SEARCH_SOURCE,
  SOURCE_PARTS,
  SQL_READ,
  STACK,
  STOP_SCRIPT,
  STRUCTURE_FIELDS_PART,
  TABLE_FIELDS,
  TABLE_FIELDS_PART,
  TABLE_READ,
  TRACE_DATA,
  TRACE_VIEW,
  TRACES,
  TRANSPORT_ADD_OBJECT,
  TRANSPORT_CREATE,
  TRANSPORT_CREATE_TASK,
  TRANSPORT_HEADER,
  TRANSPORT_MOVE_OBJECTS,
  TRANSPORT_OBJECTS,
  TRANSPORTS,
  UNIT_LISTS,
  UNIT_READS,
  UNIT_TEST,
  UNIT_TEST_RESULT,
  UNIT_TEST_STATUS,
  UPDATE_BDEF,
  UPDATE_CLASS,
  UPDATE_CLASS_TESTS,
  UPDATE_DDL,
  UPDATE_SRVD,
  UPDATE_TABLE,
  VALIDATE_BDEF,
  VALIDATE_BEHAVIOR_POOL,
  VALIDATE_DDL,
  VALIDATE_SRVB,
  VALIDATE_TABLE,
  VARIABLES,
  VERSION_SOURCE,
  VERSIONS,
  WHERE_USED,
  WRITE_CLASS_TESTS,
  WRITE_RESOURCE,
  WRITE_SCRIPT,
} from './pageTools.js';

/** The use cases' groups: the script library's, but `workaround`, which holds the workaround guides' scripts. */
export const USE_CASE_GROUPS = ['analytics', 'development', 'support'] as const;

/** One group of the use cases. */
export type UseCaseGroup = (typeof USE_CASE_GROUPS)[number];

/** One use case: a page in its group. */
export interface UseCase extends Page {
  readonly group: UseCaseGroup;
  /** A guide and prompt about using the server itself: it grants its group's profile nothing. */
  readonly profile?: false;
}

/** How each group's index page is headed and listed; the profile made from the group is offered by its summary. */
export const USE_CASE_INDEXES: Readonly<
  Record<UseCaseGroup, { readonly title: string; readonly summary: string }>
> = {
  analytics: {
    title: 'Analysis: understand what is there',
    summary:
      'Understand code and data without changing them: explain an object or a package, assess the impact of a change, trace a field, check authorizations and quality.',
  },
  development: {
    title: 'Development: write, run and hand over code',
    summary:
      'Develop: create, change and activate objects where the server’s tool set is rw; on either set run code and prepare transports.',
  },
  support: {
    title: 'Support: find a fault',
    summary:
      'Find a fault: diagnose a dump or an incident, debug running code, find where a run spends its time.',
  },
};

const CORPUS = { script: 'analytics/corpus' } as const;
/** Two session keys per script run: a script can listen on one and run the code on the other. */
const TWO_KEYS = { sessionKeys: 2 } as const;
const CALL_GRAPH = { script: 'analytics/call-graph' } as const;
const DEPENDENCY_GRAPH = { script: 'analytics/dependency-graph' } as const;
const EXCERPT = { script: 'analytics/excerpt' } as const;
const IMPACT = { script: 'analytics/impact' } as const;
/** A script may run library scripts below itself. */
const NESTED = { nestedRuns: true } as const;
/** The script library lists a catalog here. */
const LIBRARY = { library: true } as const;
/** Code runs on the system: a script run is one; none runs on legacy. */
const CODE_RUNS = { codeRuns: true } as const;
const FIELD_CATALOG = { workaround: 'field-catalog' } as const;
const CUSTOMIZING = { workaround: 'customizing' } as const;
const TRANSPORT_KEYS = { workaround: 'transport-keys' } as const;
const CLASS_ENHANCEMENT = { workaround: 'class-enhancement' } as const;
const READ_CLASS_ENHANCEMENT = {
  script: 'workaround/read-class-enhancement',
} as const;

/**
 * How a chain of library scripts runs: as one script of the model's own
 * where a script may run scripts (the scripts guide shows how), else one
 * direct run per script.
 */
const CHAIN: readonly Step[] = [
  {
    text: {
      core: "Run the chain as one script of your own: it runs the library scripts in order, passes each one’s URI to the next, and returns only a short summary and the URIs. Inside it a tool answers `{ content: [{ text }] }`, its data the JSON in that text; a resource read answers `{ uri, mime_type, text, … }`, a JSON resource’s content the JSON in `text`; a run answers the run, the script’s value in `result`. So: `const data = (a) => JSON.parse(a.content[0].text);`, a resource `JSON.parse(data(await mcp.call('ReadResource', { uri })).text)`, a library script `data(await mcp.call('RunScript', { script_uri, args })).result`.",
      compact:
        "Run the chain as one script of your own: it runs the library scripts in order, passes each one’s URI to the next, and returns only a short summary and the URIs. Inside it a tool answers `{ content: [{ text }] }`, its data the JSON in that text; a resource read answers `{ uri, mime_type, text, … }`, a JSON resource’s content the JSON in `text`; a run answers the run, the script’s value in `result`. So: `const data = (a) => JSON.parse(a.content[0].text);`, a resource `JSON.parse(data(await mcp.call('ReadResource', { uri })).text)`, a library script `data(await mcp.call('HandlerScriptRun', { script_uri, args })).result`.",
    },
    needs: [CORPUS, NESTED],
    see: [READ_RESOURCE, RUN_SCRIPT, { scriptsGuide: true }],
  },
  {
    text: 'Run the library scripts one by one, each with the URI the previous one answered.',
    needs: [CORPUS],
    unless: [NESTED],
  },
];

/**
 * The class enhancements of a class, which its bindings do not list: where
 * they are found, and how their code is read (the workaround's page says the
 * rest).
 */
const CLASS_ENHANCEMENTS: readonly Step[] = [
  {
    text: 'The bindings of a class do not list its class enhancements (`ENHO`): these add methods, or run code before, after or in place of the class’s own methods. They are among the users of the class, and in the contents of the package that holds them. Name each one that matters, and say where its code was not read.',
    needs: [WHERE_USED],
    see: [PACKAGE_CONTENTS, CLASS_ENHANCEMENT],
  },
  {
    text: 'The version list of a class enhancement (`object_type` `enhancement`, its name) names two includes: one holds its declarations and hooks, the other its method bodies. Read the active version of each with `object_type` `include`. The methods it adds may lie in includes of their own, which that list does not name.',
    needs: [VERSIONS, VERSION_SOURCE, { kind: 'onprem' }],
  },
  {
    text: 'Every include of a class enhancement, those of its added methods too, in one script, by the enhancement or by the class:',
    needs: [READ_CLASS_ENHANCEMENT],
  },
];

export const USE_CASES: readonly UseCase[] = [
  {
    group: 'analytics',
    name: 'understand-development',
    title: 'Understand a development',
    summary:
      'Explain a report, class, function module, CDS or RAP object, or document the objects in a package or transport.',
    requires: [
      {
        anyOf: [
          READ_PROGRAM,
          READ_CLASS,
          READ_FUNCTION_MODULE,
          READ_DDL,
          READ_BDEF,
          READ_SRVD,
          READ_SRVB,
          WHERE_USED,
          PACKAGE_CONTENTS,
          TRANSPORT_OBJECTS,
          CORPUS,
        ],
      },
    ],
    steps: [
      {
        text: 'For package or transport documentation, start by identifying the objects in scope.',
        needs: [{ anyOf: [TRANSPORT_OBJECTS, PACKAGE_CONTENTS] }],
        see: [
          TRANSPORT_OBJECTS,
          PACKAGE_CONTENTS,
          { hint: 'transport' },
          { hint: 'package' },
        ],
      },
      {
        text: 'For one report, class or function module, run the corpus with the object as its `root`. It collects its source and what it reaches, including a report’s includes and logical database. Read the overview and the resources for the units involved.',
        needs: [CORPUS],
      },
      {
        text: 'For documentation, run the corpus on the package or transport scope described in its catalog. Check which inventory entries the corpus did not read.',
        needs: [CORPUS],
      },
      {
        text: 'Use the call graph from the corpus index to follow the flow.',
        needs: [CORPUS, CALL_GRAPH],
      },
      {
        text: 'Use the dependency graph from the corpus index to see what the objects use and what uses them.',
        needs: [CORPUS, DEPENDENCY_GRAPH],
      },
      {
        text: 'Take the lines that prove each claim with the excerpt script, from the corpus.',
        needs: [CORPUS, EXCERPT],
      },
      ...CHAIN,
      {
        text: 'For a report, identify its units before reading: the event list and the form list name each event and form with its include and lines; the includes list names its includes; the outline names its dialog modules and local classes, and in a large program its counts by type and include orient you.',
        unless: [CORPUS],
        needs: [
          {
            anyOf: [LIST_EVENTS, LIST_FORMS, PROGRAM_INCLUDES, PROGRAM_OUTLINE],
          },
        ],
        see: [
          LIST_EVENTS,
          LIST_FORMS,
          PROGRAM_INCLUDES,
          PROGRAM_OUTLINE,
          { hint: 'program-include' },
        ],
      },
      {
        text: "Follow the flow from the events (START-OF-SELECTION first) down the calls. Read each event, form or method by its name. The lists name these units and their lines. Each read returns one unit and its size. Use a line range for a large unit, or the outline's address and the part read for a dialog module or another unit without a named read. If you still do not know which unit holds a message or table write, search the program and its includes. The includes are objects of their own, reached by a mask of the name they share with the program or by each include’s name. Read around the matching lines. Read the whole program or include when the question needs all of it.",
        see: [
          EVENT_BODY,
          FORM_BODY,
          LIST_CLASS_METHODS,
          METHOD_BODY,
          ...SOURCE_PARTS,
          SEARCH_SOURCE,
          READ_INCLUDE,
          READ_PROGRAM,
        ],
      },
      {
        text: 'When the flow calls function modules: read each one it calls by its name — its parameters alone where they answer the question, else its source with its signature —, and the includes of its group that hold the global data it uses.',
        see: [
          FUNCTION_MODULE_SIGNATURE,
          FUNCTION_MODULE_BODY,
          READ_FUNCTION_MODULE,
          FUNCTION_GROUP_INCLUDES,
          READ_FUNCTION_INCLUDE,
          { hint: 'function' },
        ],
      },
      {
        text: 'For a class, read the definition and the interfaces it implements for the public contract. Read the class source when the whole implementation matters. Use the method list and bodies to follow the entry points and their collaborators.',
        needs: [{ anyOf: [CLASS_DEFINITION, READ_CLASS, METHOD_BODY] }],
        see: [
          CLASS_DEFINITION,
          READ_CLASS,
          READ_INTERFACE,
          LIST_CLASS_METHODS,
          METHOD_BODY,
          CLASS_OUTLINE,
          { hint: 'class-interface' },
        ],
      },
      {
        text: {
          core: 'Find out whether code outside the object runs inside it: the bindings of the program, include, class or function group that holds the flow list the active source code plug-ins added there. SAP’s own objects carry them too. A program’s or function group’s bindings leave out those of its includes: ask each include by its name, or give `include_nested` with the host. A function module’s are in neither: ask its own include, `L<group>U<number>`, the number from the field `INCLUDE` of the module’s `TFDIR` row. Name the object’s type as `object_type`: `program`, `include`, `class` or `function_group`.',
          compact:
            'Find out whether code outside the object runs inside it: the bindings of the program, include, class or function group that holds the flow list the active source code plug-ins added there. SAP’s own objects carry them too. A program’s or function group’s bindings leave out those of its includes: ask each include by its name, or give `include_nested` with the host. A function module’s are in neither: ask its own include, `L<group>U<number>`, the number from the field `INCLUDE` of the module’s `TFDIR` row.',
        },
        needs: [{ anyOf: ENHANCEMENT_BINDINGS }],
        see: ENHANCEMENT_BINDINGS,
      },
      {
        text: {
          core: 'Where a plug-in lies on the flow you explain, its source, read by its name, says what it changes there (the name as `enhancement_name`, `enhoxhh` as `enhancement_spot`).',
          compact:
            'Where a plug-in lies on the flow you explain, its source, read by its name, says what it changes there.',
        },
        needs: [ENHANCEMENT_SOURCE],
        // SAP refuses a plug-in's source on the cloud.
        unless: [{ kind: 'cloud' }],
      },
      ...CLASS_ENHANCEMENTS,
      {
        text: 'Where the flow calls a BAdI, its enhancement spot names the BAdI definitions and their interfaces. The classes that implement such an interface are among its users.',
        needs: [ENHANCEMENT_SPOT],
        see: [WHERE_USED],
      },
      {
        text: 'For CDS, read the definition to trace its inputs, associations and exposed fields.',
        needs: [READ_DDL],
      },
      {
        text: 'For RAP behavior, read the behavior definition and its CDS entity. Follow the implementation class named in the definition and read the methods that implement the behavior you are explaining.',
        needs: [READ_BDEF],
        see: [READ_DDL, READ_CLASS, LIST_CLASS_METHODS, METHOD_BODY],
      },
      {
        text: 'For RAP exposure, read the service binding and its service definition. Match the exposed entities and aliases back to the CDS views.',
        needs: [READ_SRVB, READ_SRVD],
        see: [READ_DDL],
      },
      {
        text: 'For unresolved CDS or RAP references, search the package for matching statements that name the entity or implementation.',
        needs: [SEARCH_SOURCE],
      },
      {
        text: 'Cite the available source and flag details that still need verification.',
        needs: [{ anyOf: [READ_DDL, READ_BDEF, READ_SRVD, READ_SRVB] }],
        output: true,
      },
      {
        text: 'For package or transport documentation, record the purpose, public entry points, dependencies and consumers per object. Use the function-group outline for the modules and shared includes, and the same unit reads for the classes and programs in the inventory.',
        needs: [{ anyOf: [FUNCTION_GROUP_OUTLINE, ...UNIT_LISTS, WHERE_USED] }],
        see: [FUNCTION_GROUP_OUTLINE, ...UNIT_LISTS, ...UNIT_READS, WHERE_USED],
      },
      {
        text: 'Use object-name search to resolve a name the code builds at run time. When the object is known, use its lists or outline to find the unit and read it by name. Search the source when you have text and do not know where it appears.',
        needs: [{ anyOf: [SEARCH_OBJECT, SEARCH_SOURCE] }],
        see: [SEARCH_OBJECT, SEARCH_SOURCE],
      },
      {
        text: 'Identify who starts the code and which objects use it. For a report, distinguish transaction entry points from program callers.',
        needs: [WHERE_USED],
      },
      {
        text: "Only when the question asks what a parameter or a message means: read the program's selection texts and text symbols. The flow and the selection screen in the code answer the rest.",
        needs: [{ anyOf: [PROGRAM_TEXTS] }],
        see: [PROGRAM_TEXTS, { hint: 'program-include' }],
      },
      {
        text: 'Check each dynamic-call candidate the corpus lists: its target is known only at run time and is in no graph; say what it may call.',
        needs: [CORPUS],
      },
      {
        text: "Only when the question asks for a table's fields: read the full field list of the tables the code reads and writes. The statements in the code name the fields the flow uses.",
        needs: [{ anyOf: [TABLE_FIELDS] }],
        see: [TABLE_FIELDS, { hint: 'ddic' }],
      },
    ],
    answer:
      'For one object, explain its purpose, inputs, flow, data, outputs and consumers. For a package or transport, give the inventory, the relationships between objects and what each contributes. Cite the object, unit and line behind each claim, and flag dynamic calls and sources still unread.',
  },
  {
    group: 'analytics',
    name: 'change-impact',
    title: 'Find usages and assess change impact',
    summary:
      'List the users of an object or one of its parts, or assess what a change would affect.',
    requires: [WHERE_USED],
    steps: [
      {
        text: 'List where the object is used. For a list-only request, group direct users by package and object type.',
        needs: [WHERE_USED],
        unless: [CORPUS, IMPACT],
      },
      {
        text: 'For an impact assessment, run the corpus script from the object as its `root`, then the impact script on its index: the reverse dependency graph, every object that reaches the change, each use with its line — the where-used lists it reads are not read again by hand.',
        needs: [CORPUS, IMPACT],
      },
      {
        text: 'For an impact assessment, run the corpus script from the object as its `root`, then the call graph and the dependency graph from its index: they show which units reach the part that changes.',
        needs: [CORPUS, CALL_GRAPH, DEPENDENCY_GRAPH],
        unless: [IMPACT],
      },
      {
        text: 'For the impact assessment, take the lines that prove each impact with the excerpt script, from the corpus.',
        needs: [CORPUS, EXCERPT],
      },
      ...CHAIN,
      {
        text: 'Check the dynamic call candidates the corpus lists: where-used does not see a name held in a variable, and these are the calls whose target is known only at run time.',
        needs: [CORPUS],
      },
      {
        text: "For an impact assessment, where-used misses a name held in a variable. Search the object's own packages only for the name.",
        needs: [SEARCH_SOURCE],
        unless: [CORPUS],
      },
      {
        text: "For each user, consult the lists and outline first. They name the methods, events, forms and other units with their lines. Read the relevant method, event, form or function module by name. For a large unit, read a range of its lines. Use the part read with the outline's address for a unit without a named read. If you still do not know where the changed name appears, search the user's source. A program's includes are objects of their own, reached by a mask of the name they share with the program or by each include's name.",
        unless: [CORPUS],
        see: [
          SEARCH_SOURCE,
          ...UNIT_LISTS,
          ...UNIT_READS,
          CLASS_OUTLINE,
          PROGRAM_OUTLINE,
          FUNCTION_GROUP_OUTLINE,
          ...SOURCE_PARTS,
          { hint: 'class-interface' },
          { hint: 'program-include' },
          { hint: 'function' },
        ],
      },
      {
        text: {
          core: 'For an impact assessment, find out which enhancements run inside the object you change: the bindings of the program, include, class or function group list the active source code plug-ins added there. One at the place you change is affected, and it can change what your code does. A program’s or function group’s bindings leave out those of its includes: ask each include by its name, or give `include_nested` with the host. A function module’s are in neither: ask its own include, `L<group>U<number>`, the number from the field `INCLUDE` of the module’s `TFDIR` row. Name the object’s type as `object_type`: `program`, `include`, `class` or `function_group`.',
          compact:
            'For an impact assessment, find out which enhancements run inside the object you change: the bindings of the program, include, class or function group list the active source code plug-ins added there. One at the place you change is affected, and it can change what your code does. A program’s or function group’s bindings leave out those of its includes: ask each include by its name, or give `include_nested` with the host. A function module’s are in neither: ask its own include, `L<group>U<number>`, the number from the field `INCLUDE` of the module’s `TFDIR` row.',
        },
        needs: [{ anyOf: ENHANCEMENT_BINDINGS }],
        see: ENHANCEMENT_BINDINGS,
      },
      {
        text: {
          core: 'The source of a plug-in, read by its name, says which of the object’s data and units it relies on (the name as `enhancement_name`, `enhoxhh` as `enhancement_spot`).',
          compact:
            'The source of a plug-in, read by its name, says which of the object’s data and units it relies on.',
        },
        needs: [ENHANCEMENT_SOURCE],
        // SAP refuses a plug-in's source on the cloud.
        unless: [{ kind: 'cloud' }],
      },
      {
        text: 'When the change touches a BAdI, its enhancement spot names the BAdI definitions and their interfaces: the contract its implementing classes depend on.',
        needs: [ENHANCEMENT_SPOT],
        see: [WHERE_USED],
      },
      ...CLASS_ENHANCEMENTS,
      {
        text: 'For a list-only request, use the where-used list to collect direct users and group them by package and object type.',
        needs: [WHERE_USED, { anyOf: [CORPUS] }, { anyOf: [IMPACT] }],
      },
      {
        text: 'For a list of users across many objects, run the lists in one script and write the result to a resource.',
        needs: [WHERE_USED, RUN_SCRIPT, WRITE_RESOURCE],
        inScript: true,
      },
      {
        text: 'To list users of one method or routine, narrow the users down: run the corpus script over them and the call graph from its index, and keep the units that call that part.',
        needs: [CORPUS, CALL_GRAPH],
      },
      {
        text: "To list users of one method or routine, use each user's lists and outline to find candidate calling units and their lines. Read them by name and keep the ones that call that part. Use the part read with the outline's address for a unit without a named read. Search the user's source if you still do not know where the method or routine name appears. A program's includes are objects of their own, reached by a mask of the name they share with the program or by each include's name.",
        unless: [CORPUS, CALL_GRAPH],
        see: [
          SEARCH_SOURCE,
          ...UNIT_LISTS,
          ...UNIT_READS,
          CLASS_OUTLINE,
          PROGRAM_OUTLINE,
          FUNCTION_GROUP_OUTLINE,
          ...SOURCE_PARTS,
          { hint: 'class-interface' },
          { hint: 'program-include' },
          { hint: 'function' },
        ],
      },
      {
        text: 'For a dictionary object, follow its users up the chain, each by its where-used list: a domain reaches data elements, they reach structures, tables and views.',
        see: [WHERE_USED, { hint: 'ddic' }],
      },
      {
        text: "For a list-only request, search the object's own packages for dynamic uses of the name. Mark source matches as unconfirmed.",
        needs: [SEARCH_SOURCE],
      },
      {
        text: 'Resolve candidate object names with repository search. Read the owning package contents to confirm which candidates are in scope.',
        needs: [SEARCH_OBJECT],
        see: [PACKAGE_CONTENTS],
      },
      {
        text: 'When the impact depends on what changed, list the object versions and read the baseline source from its version content URI.',
        needs: [VERSIONS, VERSION_SOURCE],
      },
      {
        text: "For an impact assessment, check the open transports for the object and its users: someone else's change may meet yours. List the relevant users’ open requests.",
        needs: [TRANSPORTS],
      },
      {
        text: 'Read each candidate request or task and its object list. Match the entries to the changed object and its users to identify transport collisions.',
        needs: [TRANSPORT_HEADER, TRANSPORT_OBJECTS],
      },
    ],
    answer:
      'For a list-only request, group users by package and object type with counts, name the calling units for a selected part, and list unconfirmed dynamic candidates separately. For an impact assessment, group affected objects by how they use the changed part, give the evidence and consequences, and name the tests, joint activations and open transport risks.',
  },
  {
    group: 'analytics',
    name: 'data-and-customizing',
    title: 'Investigate data and customizing',
    summary:
      'Trace a field, a value or a client-dependent setting to its definition and source.',
    requires: [{ anyOf: [TABLE_FIELDS_PART, STRUCTURE_FIELDS_PART, READ_DDL] }],
    steps: [
      {
        text: 'Read the resolved fields of the table or structure. Follow the declared data element and domain for type, length and declared values. Record the keys, including the client field where present.',
        needs: [{ anyOf: [TABLE_FIELDS_PART, STRUCTURE_FIELDS_PART] }],
        see: [TABLE_FIELDS_PART, STRUCTURE_FIELDS_PART, ...READ_DICTIONARY],
      },
      {
        text: 'Read the CDS definition and each relevant input. Trace the requested field through aliases, joins, associations, expressions and filters to the underlying field or calculation.',
        needs: [READ_DDL],
      },
      {
        text: 'For lineage in application code, look up where the table or view is used. Search the relevant packages for the field or object name to locate the reads, writes and value transformations.',
        needs: [WHERE_USED, SEARCH_SOURCE],
      },
      {
        text: 'Read a bounded sample using the exact business and customizing keys. Select the fields needed to confirm the value and its joins. Record the SAP system and session client for client-dependent values.',
        needs: [{ tool: SQL_READ }],
      },
      {
        text: 'For a preview of one table or view, read a small sample of whole rows. Record the SAP system and session client for client-dependent values.',
        needs: [{ tool: TABLE_READ }],
      },
      {
        text: 'For field offsets, labels, check tables or fixed values still missing after the dictionary reads, follow the field-catalog workaround in a script. The script creates, activates and deletes a helper class on the SAP system.',
        needs: [FIELD_CATALOG],
        inScript: true,
      },
      {
        text: 'For settings computed by standard logic, such as factory-calendar dates and number range levels, follow the customizing workaround in a script. The script creates, activates and deletes a helper class on the SAP system.',
        needs: [CUSTOMIZING, { kind: 'onprem' }],
        inScript: true,
      },
    ],
    answer:
      'Give the field definition, the lineage with source lines, the selection keys, and the values observed in the stated system and client. Identify any metadata, computed values or client settings that still need evidence.',
  },
  {
    group: 'analytics',
    name: 'authorization-analysis',
    title: 'Analyze authorization in ABAP and CDS',
    summary:
      'Find ABAP authorization checks and CDS access controls, and identify the evidence needed to verify effective access.',
    requires: [{ anyOf: [SEARCH_SOURCE, WHERE_USED, SEARCH_OBJECT] }],
    steps: [
      {
        text: 'Search the packages in scope for `AUTHORITY-CHECK` and the authorization object name. Include the called function groups, classes and program includes. Before reading, list the unit names: a program’s lists name its forms, events and includes, and a class’s list names its methods. Then read the units that hold the checks by name to trace the checked fields and values, the handling of `sy-subrc`, and the operation each check guards.',
        needs: [SEARCH_SOURCE],
        see: [
          LIST_FORMS,
          LIST_EVENTS,
          LIST_CLASS_METHODS,
          PROGRAM_INCLUDES,
          ...SOURCE_PARTS,
          METHOD_BODY,
          FUNCTION_MODULE_BODY,
          EVENT_BODY,
          FORM_BODY,
        ],
      },
      {
        text: 'Use where-used on an authorization field (`AUTH`) to find code that uses the field. Check which object types the search covered. For one using object, request its usage lines with `in_object` where SAP serves them.',
        needs: [WHERE_USED],
      },
      {
        text: 'For CDS, search the package source for `@AccessControl.authorizationCheck` and read the relevant CDS definition. Search the repository for access-control objects (`DCLS/DL`) and relate the candidates to the entity using where-used evidence.',
        needs: [SEARCH_SOURCE, READ_DDL, SEARCH_OBJECT, WHERE_USED],
      },
      {
        text: 'When the DCL definition is available in version history, list the access-control versions and read the relevant version by its content URI. Check the version before citing its grant conditions, field mappings and PFCG aspects.',
        needs: [VERSIONS, VERSION_SOURCE],
      },
      {
        text: 'No tool of this server reads user roles or assignments directly. Where data tools are served, they may be able to read tables such as `AGR_USERS`. To confirm effective access, obtain the relevant role authorizations and assignments from an administrator, plus a test or authorization trace for the same user, client, entry point, operation and business values. Ask for the active DCL source if its rules could not be verified.',
        facts: true,
      },
    ],
    answer:
      'Give each check or access-control rule with its object, source location, checked fields and values, and the operation or rows it governs. State what the code establishes and what evidence is still needed to confirm effective access.',
  },
  {
    group: 'analytics',
    name: 'quality-and-readiness',
    title: 'Assess quality and migration readiness',
    summary:
      'Run or read ABAP Test Cockpit checks, triage findings, and assess migration or clean-core readiness.',
    requires: [{ anyOf: [ATC_RUN, ATC_FINDINGS, ATC_RESULTS, ATC_RESULT] }],
    steps: [
      {
        text: 'For a fresh ATC assessment, identify the objects or packages and agree on the check variant for the target release or clean-core policy. Run that variant and keep the worklist ID and any limit on findings.',
        needs: [ATC_RUN],
      },
      {
        text: 'If the run returned a run ID, check its status before drawing conclusions from the worklist.',
        needs: [ATC_STATUS],
      },
      {
        text: 'Read the findings when you have a worklist ID, whether the run was started here or supplied by the user.',
        needs: [ATC_FINDINGS],
      },
      {
        text: 'For a stored result, find the matching run by creator and age and note the display ID. Verify that the result covers the requested scope, variant and baseline before drawing conclusions.',
        needs: [ATC_RESULTS],
      },
      {
        text: 'Read the stored result by display ID and use its priorities and source locations to triage the findings.',
        needs: [ATC_RESULT],
      },
      {
        text: 'Read the source at representative finding locations. Group findings by check and shared cause, and identify which ones block the target, such as a dependency on an unreleased API or a changed data model.',
        needs: [{ anyOf: [...SOURCE_PARTS, READ_DDL] }],
        see: [...SOURCE_PARTS, READ_DDL],
      },
    ],
    answer:
      'Report the scope, variant, run or result ID, priorities, and remaining blockers with source evidence and remediation. State which target requirements the checks covered and where coverage, stale results or a findings cap limit the readiness assessment.',
  },
  {
    group: 'development',
    name: 'change-activate',
    title: 'Change an object and activate it',
    summary:
      'Create or change code and data definitions, check and activate them, and maintain class tests.',
    requires: [
      {
        anyOf: [
          ...ABAP_WRITES,
          ...DICTIONARY_WRITES,
          ...CDS_AND_BEHAVIOR_WRITES,
        ],
      },
      ACTIVATE_GROUP,
      { on: 'compact', link: LOCK },
    ],
    steps: [
      {
        text: "Read what changes by its name — a method's declaration or implementation, an event, a form, a function module's parameters or source, each alone (the lists name them with their lines; a large unit in a range of those lines) —, another part by its address with the part read, or the whole object where the change spans it; its group's tool hint says what is activated together.",
        see: [
          ...UNIT_LISTS,
          METHOD_SIGNATURE,
          ...UNIT_READS,
          FUNCTION_MODULE_SIGNATURE,
          ...SOURCE_PARTS,
          READ_CLASS,
          READ_INTERFACE,
          READ_PROGRAM,
          READ_INCLUDE,
          READ_FUNCTION_MODULE,
          READ_DDL,
          READ_BDEF,
          ...READ_DICTIONARY,
          { hint: 'class-interface' },
          { hint: 'program-include' },
          { hint: 'function' },
          { hint: 'cds' },
          { hint: 'ddic' },
        ],
      },
      {
        text: 'Find an open transport request of the task, or create one; a local object needs none.',
        see: [TRANSPORTS, TRANSPORT_CREATE, { hint: 'transport' }],
      },
      {
        text: 'For a class, interface, program, include or function module, choose the create, update and check tools for its type. Check an include through its containing program or function group.',
        needs: [{ anyOf: ABAP_WRITES }],
        see: [...ABAP_WRITES, MAIN_PROGRAMS, CHECK_FUNCTION_GROUP],
      },
      {
        text: 'For a table, structure, data element or domain, choose the create, update and check tools for its type.',
        needs: [{ anyOf: DICTIONARY_WRITES }],
        see: DICTIONARY_WRITES,
      },
      {
        text: 'For a CDS view or behavior definition, choose the create, update and check tools for its type.',
        needs: [{ anyOf: CDS_AND_BEHAVIOR_WRITES }],
        see: CDS_AND_BEHAVIOR_WRITES,
      },
      {
        text: {
          core: 'Call by call: create the object if new, save the change with activation disabled where the tool offers it, check the inactive version and activate related objects together. Stop before activation if the write or check fails.',
          compact:
            'Call by call: create the object if new, lock it, save with the lock handle, check the inactive version, and activate related objects together. Stop before activation if the write or check fails. Release the lock after success or failure.',
        },
        needs: [ACTIVATE_GROUP],
      },
      {
        text: 'For the same create, write, check and activation sequence in one script, use the tools linked above and stop at the first failed operation.',
        needs: [RUN_SCRIPT, ACTIVATE_GROUP],
        inScript: true,
      },
      {
        text: {
          core: 'Add or update local ABAP Unit tests of a class from their source.',
          compact:
            'Add or update local ABAP Unit tests of a class from their source. Lock the class, write the test source with that handle, release the lock and activate the class.',
        },
        needs: [WRITE_CLASS_TESTS],
        see: [UPDATE_CLASS_TESTS, LOCK_CLASS, ACTIVATE_GROUP],
      },
      {
        text: 'Run the unit tests of what you changed and of its users, using the runner for each class, program or function module. If the run returns a test run ID, read its result by that ID.',
        needs: [UNIT_TEST, UNIT_TEST_RESULT],
        see: [PROGRAM_UNIT_TEST, FUNCTION_MODULE_UNIT_TEST, UNIT_TEST_STATUS],
      },
    ],
    answer:
      'What changed (object and part), the transport request, the check and activation results, the test results; on a failure, the failed step and its message as returned.',
  },
  {
    group: 'development',
    name: 'create-rap',
    title: 'Create a RAP business object and its service',
    summary:
      'Create a RAP business object end to end: table, CDS views, behavior, service definition and binding, published.',
    requires: [CREATE_BDEF, CREATE_SRVD, CREATE_SRVB, ACTIVATE_GROUP],
    steps: [
      {
        text: 'Find an open workbench request or create one. Use the same request for each transportable object.',
        needs: [{ anyOf: [TRANSPORTS, TRANSPORT_CREATE] }],
        see: [TRANSPORTS, TRANSPORT_CREATE],
      },
      {
        text: {
          core: 'Create the table and write its DDL, then activate the table. Create the CDS views over it and save their source with `activate: false`.',
          compact:
            'Validate the names of the table and CDS views. Create the table, then lock it, write its DDL, unlock it and activate it. Create the views over it, then lock each, write its source and unlock it.',
        },
        needs: [
          CREATE_TABLE,
          UPDATE_TABLE,
          CREATE_DDL,
          UPDATE_DDL,
          ACTIVATE_GROUP,
        ],
        see: [VALIDATE_TABLE, VALIDATE_DDL, LOCK_TABLE, LOCK_DDL],
      },
      {
        text: {
          core: 'Create the behavior definition for the root CDS entity, then update the definition to write its source. Set `activate: false` when creating and when updating the behavior definition. Create the behavior implementation class, then write its main source with `FOR BEHAVIOR OF` to bind it to the definition.',
          compact:
            'Validate and create the behavior definition for the root CDS entity. Lock it, write its source and unlock it. Validate and create the behavior implementation class. Lock the pool as a class, write its main source as a class with `FOR BEHAVIOR OF` to bind it to the definition, then unlock it.',
        },
        needs: [CREATE_BDEF, UPDATE_BDEF, CREATE_BEHAVIOR_POOL, UPDATE_CLASS],
        see: [
          VALIDATE_BDEF,
          VALIDATE_BEHAVIOR_POOL,
          LOCK_BDEF,
          LOCK_CLASS,
          { hint: 'ddic' },
          { hint: 'cds' },
          { hint: 'rap' },
        ],
      },
      {
        text: 'Activate the CDS views, the behavior definition and its class together in one activation.',
        needs: [ACTIVATE_GROUP],
      },
      {
        text: {
          core: 'Create the service definition with the source that exposes the views, and activate it.',
          compact:
            'Create the service definition, then lock it, write the source that exposes the views, unlock it and activate it.',
        },
        needs: [CREATE_SRVD, ACTIVATE_GROUP],
        see: [LOCK_SRVD, UPDATE_SRVD],
      },
      {
        text: 'List the binding types and validate the binding. Create the binding for the service definition, then activate it.',
        needs: [BINDING_TYPES, VALIDATE_SRVB, CREATE_SRVB, ACTIVATE_SRVB],
      },
      {
        text: {
          core: 'Activation does not publish the service: publish it by updating the binding with the publication state `published`.',
          compact:
            'Activation does not publish the service. Lock the binding, update it with publication state `published`, then unlock it.',
        },
        needs: [PUBLISH_SRVB],
        see: [LOCK_SRVB],
      },
      {
        text: 'Read the service binding URL after publication.',
        needs: [BINDING_URLS],
      },
      {
        text: 'Use one script per stage for the sequence above. Stop at the first failure and report the messages returned by the failed operation.',
        needs: [RUN_SCRIPT, ACTIVATE_GROUP],
        inScript: true,
      },
    ],
    answer:
      'The objects created, in order, with their activation result; the service binding, whether it is published, and its URL; on a failure, the stage, the object and the message as returned.',
  },
  {
    group: 'development',
    name: 'run-code',
    title: 'Run code',
    summary:
      'Run a class, report, function module or sequence and read its output.',
    requires: [RUN_ANY],
    steps: [
      {
        text: 'A class that implements if_oo_adt_classrun: run it and read its console output.',
        needs: [RUN_CLASS],
      },
      {
        text: 'A report without selection values: run it and read its list output.',
        needs: [RUN_PROGRAM],
      },
      {
        text: 'For a function module or a report with selection values, use the helper class and pass the inputs there.',
        needs: [{ workaround: 'helper-class' }],
      },
      {
        text: 'For a sequence, identify which calls share state or a commit, then follow the run-sequence workaround for that case.',
        needs: [{ workaround: 'run-sequence' }],
      },
      {
        text: 'When a run fails with a short dump, list the matching dumps and capture the ID.',
        needs: [DUMPS],
      },
      {
        text: 'Read the matching dump by its ID to identify the exception and failing line.',
        needs: [DUMP],
      },
    ],
    answer:
      'What ran, with which inputs; its output as returned, not reinterpreted; on a failure, the message or the dump ID.',
  },
  {
    group: 'development',
    name: 'prepare-transport',
    title: 'Prepare a transport for handoff',
    summary:
      'Assemble or audit a transport request and its tasks, repository objects and customizing keys.',
    requires: [TRANSPORT_HEADER, TRANSPORT_OBJECTS],
    steps: [
      {
        text: 'Find the relevant user’s modifiable requests. Confirm the intended target and whether this change belongs in a workbench or customizing request.',
        needs: [TRANSPORTS],
      },
      {
        text: 'Read the request and task metadata and list their objects. Check status and ownership, identify the task that holds each entry, and compare the inventory with the intended change and its dependencies.',
        needs: [TRANSPORT_HEADER, TRANSPORT_OBJECTS],
      },
      {
        text: 'When the user requests a new transport, create the request with the agreed type, target, description and task type. Record the request and initial task SAP returns.',
        needs: [TRANSPORT_CREATE],
      },
      {
        text: 'When the user requests a separate task, create it under the request with the agreed owner and task type.',
        needs: [TRANSPORT_CREATE_TASK],
      },
      {
        text: 'Add agreed missing repository objects to the task by their object-directory type and name.',
        needs: [TRANSPORT_ADD_OBJECT],
      },
      {
        text: 'Move agreed entries between tasks by their positions in the source task. Read the object lists again to verify the source and destination after the move.',
        needs: [TRANSPORT_MOVE_OBJECTS, TRANSPORT_OBJECTS],
      },
      {
        text: 'For table entries such as `TABU` or `CDAT`, use the transport-keys workaround to verify which table keys the request and its tasks carry. Flag generic keys and compare their scope with the intended client-dependent changes.',
        needs: [TRANSPORT_KEYS, { kind: 'onprem' }],
      },
    ],
    answer:
      'Give the request type, target, request and task IDs, owners, object inventory and verified customizing keys. Flag missing dependencies, open tasks and any keys still to verify before the release and import handoff.',
  },
  {
    group: 'support',
    name: 'debug',
    title: 'Debug running code',
    summary:
      'Stop in running code and inspect it: breakpoints, listen, run, stack, variables.',
    requires: [
      { hint: 'debugger' },
      BREAKPOINTS,
      LISTEN,
      { on: 'compact', link: ATTACH },
      { on: 'core', link: DEBUG_WAIT },
    ],
    steps: [
      {
        text: 'To reproduce a short dump in an environment where you can rerun the code, start with the failing unit, call stack and input values from the dump. Set a breakpoint before the failure and inspect the values as execution reaches it.',
        needs: [
          DUMP,
          BREAKPOINTS,
          { anyOf: [RUN_ANY, { workaround: 'helper-class' }] },
        ],
      },
      {
        text: "Find the lines to stop at: the lists give a class's methods and a program's events and forms with their include and lines; read the unit by its name to choose the statement — a unit no list names by its address with the part read, the outline naming it —; set the breakpoints there.",
        needs: [BREAKPOINTS],
        see: [
          ...UNIT_LISTS,
          ...UNIT_READS,
          CLASS_OUTLINE,
          PROGRAM_OUTLINE,
          FUNCTION_GROUP_OUTLINE,
          ...SOURCE_PARTS,
        ],
      },
      {
        only: 'core',
        text: 'In one script: start listening and wait on one session, and start the code on another, without awaiting it first; when it stops, read the stack and the variables that matter, step, then stop the debugger.',
        needs: [LISTEN, DEBUG_WAIT, TWO_KEYS],
        see: [
          RUN_CLASS,
          RUN_PROGRAM,
          STACK,
          VARIABLES,
          DEBUG_STEP,
          DEBUG_END,
          { scriptsGuide: true },
        ],
        inScript: true,
      },
      {
        only: 'core',
        text: 'Start listening and wait in one call or script, and start the code by a separate call or run, without awaiting it from the waiting one: a script with one session key cannot run it beside the wait. When it stops, read the stack and the variables that matter, step, then stop the debugger.',
        needs: [LISTEN, DEBUG_WAIT],
        unless: [TWO_KEYS],
        see: [
          RUN_CLASS,
          RUN_PROGRAM,
          STACK,
          VARIABLES,
          DEBUG_STEP,
          DEBUG_END,
          { scriptsGuide: true },
        ],
        inScript: true,
      },
      {
        only: 'compact',
        text: 'In one script: listen on one session and start the code on another, without awaiting it first. The listen answers a `debuggee_id`: attach to it, then read the stack and the variables that matter and step; end the debug state at the end.',
        needs: [LISTEN, ATTACH, TWO_KEYS],
        see: [
          RUN_CLASS,
          RUN_PROGRAM,
          STACK,
          VARIABLES,
          DEBUG_STEP,
          DEBUG_END,
          { scriptsGuide: true },
        ],
        inScript: true,
      },
      {
        only: 'compact',
        text: 'Listen in one call or script, and start the code by a separate call or run, without awaiting it from the listening one: a script with one session key cannot run it beside the listen. The listen answers a `debuggee_id`: attach to it, then read the stack and the variables that matter and step; end the debug state at the end.',
        needs: [LISTEN, ATTACH],
        unless: [TWO_KEYS],
        see: [
          RUN_CLASS,
          RUN_PROGRAM,
          STACK,
          VARIABLES,
          DEBUG_STEP,
          DEBUG_END,
          { scriptsGuide: true },
        ],
        inScript: true,
      },
      {
        only: 'core',
        text: 'Call by call: start listening; then make two calls at once — wait for the debuggee, and start the code by a separate call without awaiting it first. When it stops, read the stack and the variables that matter, step, then stop the debugger.',
        needs: [LISTEN, DEBUG_WAIT],
        see: [RUN_CLASS, RUN_PROGRAM, STACK, VARIABLES, DEBUG_STEP, DEBUG_END],
      },
      {
        only: 'compact',
        text: 'Call by call: listen, and start the code by a separate call without awaiting the listen first. The listen answers a `debuggee_id`: attach to it, then read the stack and the variables that matter and step; end the debug state at the end.',
        needs: [LISTEN, ATTACH],
        see: [RUN_CLASS, RUN_PROGRAM, STACK, VARIABLES, DEBUG_STEP, DEBUG_END],
      },
      {
        text: 'Start the code with the run tools, or with a helper class when there is no tool to start it.',
        // A requirement, named after the tools by `see`.
        needs: [{ anyOf: [{ workaround: 'helper-class' }] }],
        see: [RUN_CLASS, RUN_PROGRAM, { workaround: 'helper-class' }],
      },
      {
        text: 'Start the code with the run tools.',
        needs: [RUN_ANY],
        unless: [{ workaround: 'helper-class' }],
        see: [RUN_CLASS, RUN_PROGRAM],
      },
    ],
    answer:
      'Where the code stopped (unit and line), the call stack, the values that explain the behavior, and what they mean for the question.',
  },
  {
    group: 'support',
    name: 'diagnose-incident',
    title: 'Diagnose an incident',
    summary:
      'Correlate short dumps, application and job logs, system messages and Gateway errors to identify the failing component.',
    requires: [{ anyOf: [DUMPS, DUMP, { workaround: 'logs' }] }],
    steps: [
      {
        text: 'List the short dumps by user, time or program to identify the relevant dump.',
        needs: [DUMPS],
      },
      {
        text: 'Read the relevant dump by its ID and record the exception, failing line and call stack.',
        needs: [DUMP],
      },
      {
        text: "From the dump take the exception, the program, include and line, and the call stack; read the unit that holds that line and the stack's units by their names — a method, an event, a form, a function module, each alone —, another unit by its address with the part read, and a range of the include's lines where the stack names no unit.",
        see: [...UNIT_READS, ...SOURCE_PARTS, READ_INCLUDE],
      },
      {
        text: "When the cause is upstream, follow the callers: run the corpus script over the stack's objects and the call graph from its index.",
        needs: [CORPUS, CALL_GRAPH],
      },
      {
        text: 'For application logs (SLG1) or background job logs (SM37), use the logs workaround. Match by incident time and user, then by application object, external number or job name.',
        needs: [{ kind: 'onprem' }, { workaround: 'logs' }],
      },
      {
        text: 'For a system message or a Gateway incident, set `feed_type` to `system_messages` or `gateway_errors` for the relevant time window.',
        needs: [DUMPS],
      },
      {
        text: 'Correlate the available dump and log evidence with any system messages or Gateway errors. Match times, user, operation and component before drawing a causal link.',
        output: true,
      },
    ],
    answer:
      'Give the incident timeline, failing component and supporting dump or log entries. Explain the likely cause, any gaps in the evidence, and how to verify a proposed fix.',
  },
  {
    group: 'support',
    name: 'trace-profile',
    title: 'Find where a run spends its time',
    summary:
      'Profile a run: trace it, read the hit list, find the hot spots and their database accesses.',
    requires: [RUN_ANY, TRACES, TRACE_VIEW],
    steps: [
      {
        only: 'core',
        text: 'Run the class or the report with `profile: true`: the run schedules the trace itself.',
        needs: [RUN_ANY],
        see: [RUN_CLASS, RUN_PROGRAM],
      },
      {
        only: 'core',
        text: 'List the trace files and take the newest of the object and your user; read its hit list first, then the statements and the database accesses of the top entries.',
        needs: [TRACES, TRACE_VIEW],
      },
      {
        only: 'compact',
        text: 'Schedule the trace parameters: the schedule answers a profiler id. Run the class or the report with that id; list the traces and take the newest of the object and your user; read its hit list first, then the statements and the database accesses of the top entries.',
        needs: [PROFILE_SCHEDULE, RUN_ANY, TRACES, TRACE_VIEW],
        see: [RUN_CLASS, RUN_PROGRAM, { hint: 'runtime-trace' }],
      },
      {
        text: {
          core: 'If the ranked analysis leaves a hot spot unexplained, read the underlying statements or database accesses for that trace.',
          compact:
            'If the ranked analysis leaves a hot spot unexplained, read the statements or database accesses for that trace with `mode: raw`.',
        },
        needs: [TRACE_DATA],
      },
      {
        text: 'Read the top units by their names to see why they are slow — a method, an event, a form, a function module, each alone —, another unit by its address with the part read.',
        see: [...UNIT_READS, ...SOURCE_PARTS],
      },
    ],
    answer:
      'The top units by time with their share of the run; the database accesses (tables, counts, time); one proposed fix per hot spot, and the measurement that would confirm it.',
  },
  {
    group: 'support',
    name: 'script-generation',
    profile: false,
    title: 'Write a script of your own',
    summary:
      'Write and run a script of your own where no library script does the work: reuse the library, read in parallel, store the results in resources.',
    requires: [RUN_SCRIPT, CODE_RUNS],
    steps: [
      {
        text: 'Look for a library script that does the work first: the library catalogs list each with its args and what it returns. Run one that fits by its URI, and write a script of your own only for what none does.',
        needs: [LIBRARY],
        see: [LIST_RESOURCES, READ_RESOURCE, RUN_SCRIPT],
      },
      {
        text: "Find the tools your script needs by action, object or use case, with the guides' tool search: it shows each tool with its call from a script. A script reaches every tool this server was started with, whatever your tool profile.",
        see: [{ scriptsGuide: true }],
      },
      {
        text: "Compose library scripts in your script instead of writing their work again: run each by its URI with the run tool (a script runs scripts a level below itself), and name each in your script's header with `@runs`.",
        needs: [LIBRARY, NESTED],
        see: [RUN_SCRIPT],
      },
      {
        text: 'Make independent reads together inside the script: start them with `Promise.all`, as many at a time as `mcp.parallelCalls` allows; keep dependent calls in order.',
        see: [{ scriptsGuide: true }],
      },
      {
        text: 'Store each result in a named resource and return the list of their URIs, each with a one-line description, instead of the data itself; the model reads only what it needs.',
        see: [WRITE_RESOURCE, LIST_RESOURCES, READ_RESOURCE],
      },
      {
        text: "Keep each run within your client's time limit for one call: a call cut by it stops its run. Split work that may take longer into stages, one run each, every stage storing in resources what the next one reads; a client that follows a run as a task takes one long run. A run started without waiting answers its handle at once: follow it by that handle, and stop it when it is no longer needed.",
        see: [GET_SCRIPT_RUN, STOP_SCRIPT, { scriptsGuide: true }],
      },
      {
        text: 'Try the script on a small input first — one object, one narrow package —, then run it on the whole.',
        see: [RUN_SCRIPT],
      },
      {
        text: 'The user starts the task and decides which scripts to keep. Save the code that worked as a script resource when the user chooses to keep it, and give them its URI. Reuse that code on related work, improve it with what you learn and run it again. Save the improved copy if the user chooses to keep it.',
        needs: [
          RUN_SCRIPT,
          READ_RESOURCE,
          { anyOf: [WRITE_SCRIPT, WRITE_RESOURCE] },
        ],
        see: [WRITE_SCRIPT, WRITE_RESOURCE],
      },
    ],
    answer:
      'What the script did, in its stages; the resources it stored, each with its URI and what it holds; what the user reads first; what stays open (objects not read, stages not run).',
  },
];

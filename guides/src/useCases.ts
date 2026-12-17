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
  ACTIVATE_GROUP,
  ATTACH,
  BINDING_TYPES,
  BREAKPOINTS,
  CLASS_DEFINITION,
  CLASS_OUTLINE,
  CREATE_BDEF,
  CREATE_SRVB,
  CREATE_SRVD,
  DEBUG_END,
  DEBUG_STEP,
  DEBUG_WAIT,
  DUMP,
  DUMPS,
  EVENT_BODY,
  FORM_BODY,
  FUNCTION_GROUP_INCLUDES,
  FUNCTION_GROUP_OUTLINE,
  FUNCTION_MODULE_BODY,
  FUNCTION_MODULE_SIGNATURE,
  GET_SCRIPT_RUN,
  LIST_CLASS_METHODS,
  LIST_EVENTS,
  LIST_FORMS,
  LIST_RESOURCES,
  LISTEN,
  LOCK,
  METHOD_BODY,
  METHOD_SIGNATURE,
  PACKAGE_CONTENTS,
  PROFILE_RUN,
  PROFILE_SCHEDULE,
  PROGRAM_INCLUDES,
  PROGRAM_OUTLINE,
  PROGRAM_TEXTS,
  PUBLISH_SRVB,
  READ_CLASS,
  READ_FUNCTION_INCLUDE,
  READ_FUNCTION_MODULE,
  READ_INCLUDE,
  READ_PROGRAM,
  READ_RESOURCE,
  RUN_ANY,
  RUN_CLASS,
  RUN_PROGRAM,
  RUN_SCRIPT,
  SEARCH_OBJECT,
  SEARCH_SOURCE,
  SOURCE_PARTS,
  STACK,
  STOP_SCRIPT,
  TABLE_FIELDS,
  TRACE_VIEW,
  TRACES,
  TRANSPORT_CREATE,
  TRANSPORT_OBJECTS,
  TRANSPORTS,
  UNIT_LISTS,
  UNIT_READS,
  UNIT_TEST,
  UPDATE,
  VARIABLES,
  WHERE_USED,
  WRITE_ANY,
  WRITE_RESOURCE,
} from './pageTools.js';

/** The use cases' groups: the script library's, but `workaround`, which holds the workaround guides' scripts. */
export const USE_CASE_GROUPS = ['analytics', 'development', 'support'] as const;

/** One group of the use cases. */
export type UseCaseGroup = (typeof USE_CASE_GROUPS)[number];

/** One use case: a page in its group. */
export interface UseCase extends Page {
  readonly group: UseCaseGroup;
}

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
    see: [{ scriptsGuide: true }],
  },
  {
    text: 'Run the library scripts one by one, each with the URI the previous one answered.',
    needs: [CORPUS],
    unless: [NESTED],
  },
];

export const USE_CASES: readonly UseCase[] = [
  {
    group: 'analytics',
    name: 'explain-report',
    title: 'Explain what a program does',
    summary:
      'Explain a program, or a set of objects: its purpose, inputs, flow, data and output.',
    requires: [{ hint: 'program-include' }],
    steps: [
      {
        text: 'Start with the corpus script from the program as its `root`: it reads the program, its includes, its logical database and the code of what the program calls once into resources (a customer program: its whole development, to the closure). Read the overview it answers, then the resources of the objects the flow runs through, each whole.',
        needs: [CORPUS],
      },
      {
        text: 'Then the call graph and, when the program uses other objects, the dependency graph, from the corpus index.',
        needs: [CORPUS, CALL_GRAPH],
        see: [DEPENDENCY_GRAPH],
      },
      {
        text: 'Take the lines that prove each claim with the excerpt script, from the corpus.',
        needs: [CORPUS, EXCERPT],
      },
      ...CHAIN,
      {
        text: "Know the program's units by name before you read them: the event list and the form list name each event and form with its include and lines; the includes list names its includes; the outline names its dialog modules and local classes, and in a large program its counts by type and include orient you.",
        unless: [CORPUS],
        see: [
          LIST_EVENTS,
          LIST_FORMS,
          PROGRAM_INCLUDES,
          PROGRAM_OUTLINE,
          { hint: 'program-include' },
        ],
      },
      {
        text: "Follow the flow from the events (START-OF-SELECTION first) down the calls, by the names the code calls: read each event and form by its name, a method by its name (the class's method list names them with their lines) — each read answers that unit alone, its own size; a large unit in a range of the lines its list gives. A dialog module, a local class's method or another unit no list names is read by its address with the part read. To find a place the code names by no unit (a message, a table it writes), search the program and its includes for its text — the includes are objects of their own: a mask of the name they share with the program, or each include by its name; the hits give the include and line; read around those lines. Read the program or an include whole where the question needs all of it.",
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
        text: 'Find an object the code names only by a text, or a name it builds at run time: search the objects by name and the source by the text.',
        needs: [{ anyOf: [SEARCH_OBJECT, SEARCH_SOURCE] }],
        see: [SEARCH_OBJECT, SEARCH_SOURCE],
      },
      {
        text: "Name the program's consumers: the transactions and programs that start it, the objects that use it.",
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
      'What the program is for, in one paragraph; its inputs (the selection screen); its main flow as numbered steps in call order, each naming its unit; the data it reads and writes; its output; who starts or uses it; and what stays open (dynamic calls, units not read). Name the unit and line behind each claim so the reader can check it.',
  },
  {
    group: 'analytics',
    name: 'change-impact',
    title: 'The impact of a change',
    summary:
      'What a change to an object would touch: its users, what breaks, what to test and activate together.',
    requires: [WHERE_USED],
    steps: [
      {
        text: 'List where the object is used.',
        needs: [WHERE_USED],
        unless: [IMPACT],
      },
      {
        text: 'Run the corpus script from the object as its `root`, then the impact script on its index: the reverse dependency graph, every object that reaches the change, each use with its line — the where-used lists it reads are not read again by hand.',
        needs: [CORPUS, IMPACT],
      },
      {
        text: 'Run the corpus script from the object as its `root`, then the call graph and the dependency graph from its index: they show which units reach the part that changes.',
        needs: [CORPUS, CALL_GRAPH, DEPENDENCY_GRAPH],
        unless: [IMPACT],
      },
      {
        text: 'Take the lines that prove each impact with the excerpt script, from the corpus.',
        needs: [CORPUS, EXCERPT],
      },
      ...CHAIN,
      {
        text: 'Check the dynamic call candidates the corpus lists: where-used does not see a name held in a variable, and these are the calls whose target is known only at run time.',
        needs: [CORPUS],
      },
      {
        text: "Search the source for the name where it may be used dynamically — where-used does not see a name held in a variable — in the object's own packages only, never a whole application area: a search over a large package runs for minutes.",
        needs: [SEARCH_SOURCE],
        unless: [CORPUS],
      },
      {
        text: "Read the unit of each user that reaches the change, by its name: a search over the user for the changed name (a program's includes are objects of their own: a mask of the name they share with the program, or each include by its name) gives the include and line of each use, the lists name a class's methods and a program's events and forms with their lines; read that method, event, form or function module alone, a large one in a range of its lines. A unit no list names (a dialog module, a local class's method) is read by its address with the part read, the outline naming it.",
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
        text: 'For a dictionary object, follow its users up the chain, each by its where-used list: a domain reaches data elements, they reach structures, tables and views.',
        see: [WHERE_USED, { hint: 'ddic' }],
      },
      {
        text: "Check the open transports for the object and its users: someone else's change may meet yours.",
        needs: [TRANSPORTS],
      },
    ],
    answer:
      'The affected objects grouped by how they are affected (calls the changed part, uses its type, inherits or implements it, uses it dynamically), each with what breaks (syntax or behavior) and the line that shows it; the unit tests to run; the objects to activate together; the open transports that touch them.',
  },
  {
    group: 'analytics',
    name: 'find-usages',
    title: 'Where an object is used',
    summary:
      'Where an object, or one part of it, is used, grouped so a long list stays readable.',
    requires: [WHERE_USED],
    steps: [
      {
        text: 'List where the object is used.',
        needs: [WHERE_USED],
      },
      {
        text: 'For many objects, run the lists in one script and write the result to a resource.',
        needs: [WHERE_USED],
        inScript: true,
      },
      {
        text: 'For one method or one routine, narrow the users down: run the corpus script over them and the call graph from its index, and keep the units that call that part.',
        needs: [CORPUS, CALL_GRAPH],
      },
      {
        text: "For one method or one routine: find the units of each user that may call it — a search over the user for its name (a program's includes are objects of their own: a mask of the name they share with the program, or each include by its name) gives the include and line of each call, the lists name the user's methods, events and forms with their lines —, read those units by their names, and keep the ones that call that part. A unit no list names is read by its address with the part read, the outline naming it.",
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
        text: 'Search the source for the name to find dynamic uses, which where-used does not list.',
        needs: [SEARCH_SOURCE],
      },
    ],
    answer:
      'The users grouped by package and object type, with counts; for a part, the calling units; the dynamic-use candidates apart, marked as unconfirmed.',
  },
  {
    group: 'analytics',
    name: 'document-development',
    title: 'Document a development',
    summary:
      'Document a development, a transport or a package: what each object does, how they call and use each other, with the lines that show it.',
    requires: [{ hint: 'package' }],
    steps: [
      {
        text: "Name the development: a transport's objects, or a package's.",
        see: [
          TRANSPORT_OBJECTS,
          PACKAGE_CONTENTS,
          { hint: 'transport' },
          { hint: 'package' },
        ],
      },
      {
        text: "Run the corpus script over it: the package scope, or the transport's scope where the corpus catalog lists one (else its objects as an objects scope).",
        needs: [CORPUS],
      },
      {
        text: 'Then both graphs from the corpus index: the call graph for the flow, the dependency graph for what the development uses and what uses it.',
        needs: [CORPUS, CALL_GRAPH, DEPENDENCY_GRAPH],
      },
      {
        text: 'Take the lines that prove each statement with the excerpt script, from the corpus.',
        needs: [CORPUS, EXCERPT],
      },
      ...CHAIN,
      {
        text: 'List where each object is used: what uses the development.',
        needs: [WHERE_USED],
        unless: [CORPUS],
      },
      {
        text: "Know each object's units by name before you read them: the lists name a class's methods and a program's events and forms with their lines; the outline names the rest — a function group's modules, a dialog module, a local class —, and in a large object its counts by type and include orient you. Then read by their names the units that carry what it does — a class's definition, a method, an event, a form, a function module's parameters or source, each alone —, another unit by its address with the part read, and an object whole where a statement needs all of it; find a place no unit names with a search over the object — a program with its includes, which are objects of their own —, then read around its lines.",
        unless: [CORPUS],
        see: [
          ...UNIT_LISTS,
          CLASS_OUTLINE,
          PROGRAM_OUTLINE,
          FUNCTION_GROUP_OUTLINE,
          CLASS_DEFINITION,
          ...UNIT_READS,
          FUNCTION_MODULE_SIGNATURE,
          ...SOURCE_PARTS,
          READ_CLASS,
          READ_PROGRAM,
          READ_INCLUDE,
          READ_FUNCTION_MODULE,
          FUNCTION_GROUP_INCLUDES,
          SEARCH_SOURCE,
          { hint: 'class-interface' },
          { hint: 'program-include' },
          { hint: 'function' },
        ],
      },
    ],
    answer:
      'Per object: what it is for, its main units and how they call each other, what it uses and what uses it, the tables it reads and writes; one excerpt with include and line per statement; what stays open (dynamic calls, objects not read).',
  },
  {
    group: 'development',
    name: 'change-activate',
    title: 'Change an object and activate it',
    summary:
      'Change an object safely: read what changes, write it, check, activate, test.',
    requires: [WRITE_ANY, ACTIVATE_GROUP, { on: 'compact', link: LOCK }],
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
          READ_PROGRAM,
          READ_INCLUDE,
          READ_FUNCTION_MODULE,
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
        only: 'core',
        text: 'In one script: write the change, check it, then activate it together with its related objects. Stop at the first failed step: no activation after a failed write.',
        needs: [ACTIVATE_GROUP],
        inScript: true,
      },
      {
        only: 'compact',
        text: 'In one script: lock, write the change with the lock handle, check, activate it together with its related objects, unlock. Stop at the first failed step, with no activation after a failed write, and unlock also after a failure.',
        needs: [LOCK, UPDATE, ACTIVATE_GROUP],
        inScript: true,
      },
      {
        only: 'core',
        text: 'Call by call: write the change with the update tool of its type, check it, then activate it together with its related objects in one activation. Stop at the first failed call: no activation after a failed write.',
        needs: [WRITE_ANY, ACTIVATE_GROUP],
      },
      {
        only: 'compact',
        text: 'Call by call: lock the object, write the change with the lock handle, check it, activate it together with its related objects, and unlock it — also after a failed call. Stop at the first failed call: no activation after a failed write.',
        needs: [LOCK, UPDATE, ACTIVATE_GROUP],
      },
      {
        text: 'Run the unit tests of what you changed and of its users.',
        needs: [UNIT_TEST],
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
        text: 'Create in this order: the table, the CDS views over it, the behavior definition and its implementation class, the service definition, the service binding. Validate each name before you create it, and use one transport request for all.',
        needs: [CREATE_BDEF, CREATE_SRVD],
        see: [{ hint: 'ddic' }, { hint: 'cds' }, { hint: 'rap' }],
      },
      {
        text: 'Activate the views, the behavior definition and its class together, in one activation; then the service definition.',
        needs: [ACTIVATE_GROUP],
      },
      {
        text: 'Before the binding: list the binding types and validate the binding; then create it and activate it.',
        needs: [BINDING_TYPES, CREATE_SRVB],
      },
      {
        text: 'Activation does not publish the service: publish it by updating the binding with the publication state `published`.',
        needs: [PUBLISH_SRVB],
      },
      {
        text: 'Write each object in one script per stage, stopping at the first failure; read the activation messages when an activation fails.',
        inScript: true,
      },
    ],
    answer:
      'The objects created, in order, with their activation result; the service binding, whether it is published, and its URL; on a failure, the stage, the object and the message as returned.',
  },
  {
    group: 'development',
    name: 'run-class-or-fm',
    title: 'Run a class, a report or a function module',
    summary:
      'Run code on the system and read its result: a class, a report, a function module.',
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
        text: 'A function module, or a report that needs selection values: there is no tool to run it; run it through a helper class.',
        needs: [{ workaround: 'helper-class' }],
      },
      {
        text: 'Several in a row, above all when they must share one session or one commit: run them in sequence.',
        needs: [{ workaround: 'run-sequence' }],
      },
      {
        text: 'When the run fails with a short dump: list the dumps and read it.',
        needs: [DUMPS],
      },
    ],
    answer:
      'What ran, with which inputs; its output as returned, not reinterpreted; on a failure, the message or the dump.',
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
        see: [{ scriptsGuide: true }],
        inScript: true,
      },
      {
        only: 'core',
        text: 'Start listening and wait in one call or script, and start the code by a separate call or run, without awaiting it from the waiting one: a script with one session key cannot run it beside the wait. When it stops, read the stack and the variables that matter, step, then stop the debugger.',
        needs: [LISTEN, DEBUG_WAIT],
        unless: [TWO_KEYS],
        inScript: true,
      },
      {
        only: 'compact',
        text: 'In one script: listen on one session and start the code on another, without awaiting it first. The listen answers a `debuggee_id`: attach to it, then read the stack and the variables that matter and step; end the debug state at the end.',
        needs: [LISTEN, ATTACH, TWO_KEYS],
        see: [{ scriptsGuide: true }],
        inScript: true,
      },
      {
        only: 'compact',
        text: 'Listen in one call or script, and start the code by a separate call or run, without awaiting it from the listening one: a script with one session key cannot run it beside the listen. The listen answers a `debuggee_id`: attach to it, then read the stack and the variables that matter and step; end the debug state at the end.',
        needs: [LISTEN, ATTACH],
        unless: [TWO_KEYS],
        inScript: true,
      },
      {
        only: 'core',
        text: 'Call by call: start listening; then make two calls at once — wait for the debuggee, and start the code by a separate call without awaiting it first. When it stops, read the stack and the variables that matter, step, then stop the debugger.',
        needs: [LISTEN, DEBUG_WAIT],
        see: [STACK, VARIABLES, DEBUG_STEP, DEBUG_END],
      },
      {
        only: 'compact',
        text: 'Call by call: listen, and start the code by a separate call without awaiting the listen first. The listen answers a `debuggee_id`: attach to it, then read the stack and the variables that matter and step; end the debug state at the end.',
        needs: [LISTEN, ATTACH],
        see: [STACK, VARIABLES, DEBUG_STEP, DEBUG_END],
      },
      {
        text: 'Start the code with the run tools, or with a helper class when there is no tool to start it.',
        needs: [{ anyOf: [RUN_ANY, { workaround: 'helper-class' }] }],
        see: [RUN_CLASS, RUN_PROGRAM, { workaround: 'helper-class' }],
      },
    ],
    answer:
      'Where the code stopped (unit and line), the call stack, the values that explain the behavior, and what they mean for the question.',
  },
  {
    group: 'support',
    name: 'dump-analysis',
    title: 'Find why a short dump happened',
    summary:
      'Analyse a short dump: the exception, the failing line, the values, the cause and a fix.',
    requires: [DUMPS, DUMP],
    steps: [
      {
        text: 'List the short dumps by user, time or program, then read the one that matters by its id.',
        needs: [DUMPS, DUMP],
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
        text: 'Reproduce it with the values the dump shows, in the debugger when the values alone do not explain it.',
        needs: [{ hint: 'debugger' }],
      },
    ],
    answer:
      'What failed (exception, program and line), why (the values at the failure and where they came from), a proposed fix, and how to verify it.',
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
        needs: [PROFILE_SCHEDULE, PROFILE_RUN, TRACES, TRACE_VIEW],
        see: [{ hint: 'runtime-trace' }],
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
    title: 'Write a script of your own',
    summary:
      'Write and run a script of your own where no library script does the work: reuse the library, read in parallel, store the results in resources.',
    requires: [RUN_SCRIPT, CODE_RUNS],
    steps: [
      {
        text: 'Look for a library script that does the work first: the library catalogs list each with its args and what it returns. Run one that fits by its URI, and write a script of your own only for what none does.',
        needs: [LIBRARY],
        see: [LIST_RESOURCES, READ_RESOURCE],
      },
      {
        text: "Find the tools your script needs by action, object or use case, with the guides' tool search: it shows each tool with its call from a script. A script reaches every tool this server was started with, whatever your tool profile.",
      },
      {
        text: "Compose library scripts in your script instead of writing their work again: run each by its URI with the run tool (a script runs scripts a level below itself), and name each in your script's header with `@runs`.",
        needs: [LIBRARY, NESTED],
        see: [RUN_SCRIPT],
      },
      {
        text: 'Make independent reads together inside the script: start them with `Promise.all`, as many at a time as `mcp.parallelCalls` allows; keep dependent calls in order.',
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
    ],
    answer:
      'What the script did, in its stages; the resources it stored, each with its URI and what it holds; what the user reads first; what stays open (objects not read, stages not run).',
  },
];

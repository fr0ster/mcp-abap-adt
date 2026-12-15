/**
 * The use cases (spec §7): ready advice for a typical task, grouped like
 * the script library — `mcp-abap://guide/usecase/<group>/<name>`. Each says
 * which library script to start with, how to compose scripts, what to read
 * next with which tools and how to shape the answer; it links to the tool
 * hints and workarounds it builds on instead of repeating them. Nothing
 * here is about any one task or object.
 */
import type { Link, Page, Step } from './pages.js';
import {
  ACTIVATE_GROUP,
  ATTACH,
  BINDING_TYPES,
  BREAKPOINTS,
  CREATE_BDEF,
  CREATE_SRVB,
  CREATE_SRVD,
  DEBUG_END,
  DEBUG_STEP,
  DEBUG_WAIT,
  DUMP,
  DUMPS,
  LISTEN,
  LOCK,
  PROGRAM_TEXTS,
  PUBLISH_SRVB,
  RUN_ANY,
  RUN_CLASS,
  RUN_PROGRAM,
  SEARCH_SOURCE,
  STACK,
  TABLE_FIELDS,
  TRACE_VIEW,
  TRACES,
  TRANSPORTS,
  UNIT_TEST,
  UPDATE,
  VARIABLES,
  WHERE_USED,
  WRITE_ANY,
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

/**
 * A follow-up step that needs the tool `x`, as two: the step itself where
 * the model holds `x`, and its twin where only a script does (tiny, a
 * script-only narrowing) — the same subject worded as calls inside a
 * script of the model's own. `names` keeps `x` named after the step, as the
 * step named it before (a step that only pointed at a hint names none).
 */
function viaScript(
  step: Step,
  x: Link,
  subject: string,
  names: boolean,
): readonly Step[] {
  const model: Link = { caller: 'model', link: x };
  const hidden = [...(step.unless ?? []), model];
  return [
    {
      ...step,
      needs: [...(step.needs ?? []).filter((link) => link !== x), model],
      ...(names ? { see: [...(step.see ?? []), x] } : {}),
    },
    {
      text: `${subject}: make these calls inside a script of your own (the scripts guide shows how) and return only what the answer needs.`,
      needs: [{ caller: 'script', link: x }],
      unless: [hidden.length === 1 ? model : { anyOf: hidden }],
      see: [x, { scriptsGuide: true }],
    },
  ];
}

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
        text: 'Start with the corpus script from the program as its `root`: it reads the program, its includes, its logical database and the code of what the program calls once into resources (a customer program: its whole development, to the closure). Read the overview it answers first, then the resource of the one object you need.',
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
        text: "Read the program's structure, then its units in parts: the events first, then what they call.",
        unless: [CORPUS],
        see: [{ hint: 'program-include' }],
      },
      {
        text: 'Follow the flow from the events (START-OF-SELECTION first) down the calls; read only the units the question needs.',
      },
      ...viaScript(
        {
          text: "Only when the question asks what a parameter or a message means: read the program's selection texts and text symbols. The flow and the selection screen in the code answer the rest.",
          see: [{ hint: 'program-include' }],
        },
        PROGRAM_TEXTS,
        "Only when the question asks what a parameter or a message means: read the program's selection texts and text symbols",
        false,
      ),
      {
        text: 'Check each dynamic-call candidate the corpus lists: its target is known only at run time and is in no graph; say what it may call.',
        needs: [CORPUS],
      },
      ...viaScript(
        {
          text: "Only when the question asks for a table's fields: read the full field list of the tables the code reads and writes. The statements in the code name the fields the flow uses.",
          see: [{ hint: 'ddic' }],
        },
        TABLE_FIELDS,
        "Only when the question asks for a table's fields: read the full field list of the tables the code reads and writes",
        false,
      ),
    ],
    answer:
      'What the program is for, in one paragraph; its inputs (the selection screen); its main flow as numbered steps in call order, each naming its unit; the data it reads and writes; its output; and what stays open (dynamic calls, units not read). Name the unit and line behind each claim so the reader can check it.',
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
      ...viaScript(
        {
          text: "Search the source for the name where it may be used dynamically — where-used does not see a name held in a variable — in the object's own packages only, never a whole application area: a search over a large package runs for minutes.",
          needs: [SEARCH_SOURCE],
          unless: [CORPUS],
        },
        SEARCH_SOURCE,
        "Search the source for the name where it may be used dynamically, in the object's own packages only, never a whole application area",
        true,
      ),
      {
        text: 'For a dictionary object, follow its users up the chain: a domain reaches data elements, they reach structures, tables and views.',
        see: [{ hint: 'ddic' }],
      },
      ...viaScript(
        {
          text: "Check the open transports for the object and its users: someone else's change may meet yours.",
          needs: [TRANSPORTS],
        },
        TRANSPORTS,
        'Check the open transports for the object and its users',
        true,
      ),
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
      ...viaScript(
        {
          text: 'Search the source for the name to find dynamic uses, which where-used does not list.',
          needs: [SEARCH_SOURCE],
        },
        SEARCH_SOURCE,
        'Search the source for the name to find dynamic uses, which where-used does not list',
        true,
      ),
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
        see: [{ hint: 'transport' }, { hint: 'package' }],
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
        text: "Read each object's structure, then only the parts that say what it does.",
        unless: [CORPUS],
        see: [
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
        text: "Read only the part that changes, through its group's tool hint; the hint says what to read in parts and what to activate together.",
        see: [
          { hint: 'class-interface' },
          { hint: 'program-include' },
          { hint: 'function' },
          { hint: 'cds' },
          { hint: 'ddic' },
        ],
      },
      {
        text: 'Find an open transport request of the task, or create one; a local object needs none.',
        see: [{ hint: 'transport' }],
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
        text: 'Find the lines to stop at by reading the code in parts; set the breakpoints there.',
        needs: [BREAKPOINTS],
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
        text: "From the dump take the exception, the program, include and line, and the call stack; read that part of the source and the stack's units.",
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
        text: 'Profile the run and read its trace as the runtime hint says, the hit list first.',
        needs: [{ hint: 'runtime-trace' }],
      },
      {
        text: 'Read the source parts of the top units to see why they are slow.',
      },
    ],
    answer:
      'The top units by time with their share of the run; the database accesses (tables, counts, time); one proposed fix per hot spot, and the measurement that would confirm it.',
  },
];

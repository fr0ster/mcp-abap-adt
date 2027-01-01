/**
 * @script collect-facts
 * @description Collects the facts that the code of an object, of packages or of a transport shows,
 * in one run. What it is: type, package, what it consists of, its entry points, what it uses, what
 * enhances it. What its code does, one table each: inputs (selection screen fields, parameters,
 * files read), database tables with their access and the fields named, messages, authorization
 * checks, external calls, calls of function modules and of enhancements, outputs with the calls that
 * lead to them, events, conditions, screens, the layout of the selection screens (screens, blocks,
 * tabs, with their titles); every row with its object, include and line. How: reads
 * the code from SAP once, builds the call and the dependency graph, takes each statement
 * apart, and reads the texts, messages and table fields the rows need. It concludes nothing, and
 * names what it did not read; stores what it read in session resources.
 * @input {
 *   "type": "object",
 *   "description": "Give one scope, as development-overview takes it: a root for a report, class, function group or function module, packages for a development, or a transport for its objects. Runs development-overview, then code-facts on its corpus index. The purpose and the business rules are yours to conclude from the code: the answer holds the facts. With root, depth defaults to 0: the object with its includes alone; packages and transport read as development-overview reads them. The script only reads SAP. Take the lines each claim rests on with excerpt. A stage that fails leaves the other's results standing: failed names it with its error, and next has the step that runs it again.",
 *   "properties": {
 *     "root": {
 *       "type": "object",
 *       "properties": {
 *         "type": {
 *           "type": "string"
 *         },
 *         "name": {
 *           "type": "string"
 *         }
 *       },
 *       "required": [
 *         "type",
 *         "name"
 *       ],
 *       "description": "With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module), read whole with its includes; how far beyond is depth."
 *     },
 *     "depth": {
 *       "type": "integer",
 *       "description": "With root only: at most this many hops of references from the root, as corpus takes it. Default 0: the root with its includes alone, not the development around it. Give 1 to read what the root calls as well, more for further hops: what a program puts out, reads or checks inside the function modules, classes and programs it calls is found from 1 on."
 *     },
 *     "packages": {
 *       "type": "array",
 *       "items": {
 *         "type": "string"
 *       },
 *       "description": "The development's packages, each with its subpackages."
 *     },
 *     "transports": {
 *       "type": "array",
 *       "items": {
 *         "type": "string"
 *       },
 *       "description": "With packages: the development's transport requests, to take in the standard sources it modifies."
 *     },
 *     "transport": {
 *       "type": "string",
 *       "description": "One transport request whose objects to read, instead of a root or packages."
 *     }
 *   },
 *   "anyOf": [{"required": ["root"]}, {"required": ["packages"]}, {"required": ["transport"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: objects, those of the corpus by role, and beside it the rows of each table of facts that has any, by the table's name. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. facts, the overview development-overview answers (what it is, what it consists of, its entry points, what it uses, its enhancements, what is not known); tables, the code facts — their overview_uri to read first, facts_uri, gaps_uri, the rows by table and the evidence of how far they go; the URIs of the corpus and both graphs; runs (how many stages finished), counts and gaps by stage, failed (each stage that failed with its error: its URIs are absent, the others' stand; where development-overview fails, its error is the whole answer; code-facts with state not run where development-overview read no corpus index) and runs_uri, the record of the runs; system, the SAP system the runs reached. The source stays in the corpus's resources, and the conclusions — purpose, business rules — are the reader's. resources lists every resource the runs wrote and the record, each with a line saying what it holds, and next the steps that read on: the resource to read first, a resource not in resources, the scripts to run.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "facts": {"type": "object", "description": "The facts development-overview answers, as it answers them."},
 *         "tables": {"type": "object", "description": "The code facts: overview_uri, facts_uri, gaps_uri where something is missing, rows (the rows by table) and evidence (what the run established and where its knowledge ends)."},
 *         "index_uri": {"type": "string"},
 *         "overview_uri": {"type": "string"},
 *         "candidates_uri": {"type": "string"},
 *         "call_graph_uri": {"type": "string"},
 *         "call_overview_uri": {"type": "string"},
 *         "dependency_graph_uri": {"type": "string"},
 *         "dependency_overview_uri": {"type": "string"},
 *         "development_uri": {"type": "string", "description": "The development inventory, with packages."},
 *         "runs": {"type": "integer"},
 *         "failed": {"type": "array", "description": "Only where a stage failed or was not run: each { script, args, state, stopped_by, error }; its URIs are absent, the other stages' stand."},
 *         "gaps": {"type": "object", "description": "How many gaps each stage states, by script: what it could not read; the gaps themselves are in its resource."},
 *         "counts": {"type": "object"},
 *         "runs_uri": {"type": "string"},
 *         "system": {"type": "string"},
 *         "routes": {"type": "array", "items": {"enum": ["library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["runs", "counts", "gaps", "runs_uri", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"objects": {"type": "array"}}, "required": ["objects"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Collects the information to analyse an object, packages or a transport: selection screens, data access, messages, authorizations, calls, events, outputs etc.
 * @calls HandlerScript run
 * @calls HandlerResource write
 * @runs analysis/development-overview
 * @runs analysis/code-facts
 * @stores corpus-index
 * @stores development
 * @route library
 * @set compact
 * @group analysis
 */

/** The analysis library: the scripts this one runs, and those its answer names. */
const LIBRARY = 'mcp-abap://library/analysis/';
/** The tool that runs a script of this set. */
const RUN_TOOL = 'HandlerScript';

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** The runs made, in order: each script's URI, its args and its answer. */
const made = [];
/** The data of the runs: the objects of the corpus and the rows of the tables. */
const data = {};
/** The runs that failed or could not be made: each script's URI, its args, how it ended and its error. */
const failed = [];
/** The SAP system the runs reached, where one named it. */
let system;

/**
 * Runs the library script `name` with `input`, one level down, and answers
 * its result; a run refused or not finished goes to `failed`, and answers
 * undefined.
 */
async function run(name, input) {
  const script = `${LIBRARY}${name}.js`;
  const answer = await mcp.call(RUN_TOOL, { action: 'run', runs: [{ script_uri: script, args: input }] }, { session: 0 });
  if (answer.isError) {
    failed.push({ script, args: input, state: 'refused', error: { message: textOf(answer) } });
    return undefined;
  }
  const [ran] = JSON.parse(textOf(answer)).runs;
  if (ran.state !== 'finished') {
    failed.push({
      script,
      args: input,
      state: ran.state,
      ...(ran.stopped_by === undefined ? {} : { stopped_by: ran.stopped_by }),
      error: ran.error ?? null,
    });
    return undefined;
  }
  if (system === undefined && typeof ran.system === 'string') system = ran.system;
  // The record keeps the summary alone: the data is in the resources it names.
  made.push({ script, args: input, answer: ran.result.summary });
  Object.assign(data, ran.result.data);
  return ran.result.summary;
}

/** An answer's counts: its numbers, and its objects of numbers (rows by table). */
function countsOf(result) {
  const counts = {};
  for (const [key, value] of Object.entries(result)) {
    const numbers =
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.values(value).every((each) => typeof each === 'number');
    if (typeof value === 'number' || numbers) counts[key] = value;
  }
  return counts;
}

/** The URIs of development-overview's answer this one passes on. */
const EXPLAIN_URIS = [
  'development_uri',
  'index_uri',
  'overview_uri',
  'candidates_uri',
  'call_graph_uri',
  'call_overview_uri',
  'dependency_graph_uri',
  'dependency_overview_uri',
];

const scopes = [args.root, args.packages, args.transport].filter((scope) => scope !== undefined);
if (scopes.length !== 1) throw new Error('Give one of root, packages or transport.');
if (args.transports !== undefined && args.packages === undefined) {
  throw new Error('transports: only applies with packages');
}
if (args.depth !== undefined && args.root === undefined) {
  throw new Error('depth: only applies with root');
}

const scope = args.root !== undefined ? { root: args.root, depth: args.depth ?? 0 } : args.packages !== undefined ? { packages: args.packages, ...(args.transports === undefined ? {} : { transports: args.transports }) } : { transport: args.transport };
const label =
  args.root !== undefined
    ? `${args.root.type} ${args.root.name} / facts`
    : args.packages !== undefined
      ? `DEVC ${args.packages[0]} / facts`
      : `TRANSPORT ${args.transport} / facts`;

const explained = await run('development-overview', scope);
if (explained === undefined) {
  // Nothing finished: there is no result to answer, only the stage's error.
  const { args: _given, ...error } = failed[0];
  throw new Error(JSON.stringify(error));
}

// The code facts read the corpus index alone; without one there is nothing to read them from.
const facts =
  explained.index_uri === undefined
    ? undefined
    : await run('code-facts', { index: explained.index_uri });
if (explained.index_uri === undefined) {
  failed.push({
    script: `${LIBRARY}code-facts.js`,
    args: {},
    state: 'not run',
    error: { message: 'no corpus index was read: development-overview answered none' },
  });
}

const written = await mcp.call('HandlerResource', {
  action: 'write',
  kind: 'transfer',
  text: JSON.stringify({ use_case: 'collect-facts', runs: made, ...(failed.length > 0 ? { failed } : {}) }),
  description: label,
  mime_type: 'application/json',
});
if (written.isError) throw new Error(`HandlerResource write: ${textOf(written)}`);
const record = JSON.parse(textOf(written)).uri;

/** The resource to read first: the tables' overview, else what development-overview names first. */
const first = facts?.overview_uri ?? explained.overview_uri ?? explained.development_uri ?? explained.runs_uri;

const resources = [];
const seen = new Set();
for (const each of [...explained.resources, ...(facts?.resources ?? [])]) {
  if (seen.has(each.uri)) continue;
  seen.add(each.uri);
  resources.push(each);
}
resources.push({
  uri: record,
  holds: `the record of the ${made.length} runs of this collection: each script with its args and the summary of its answer${failed.length > 0 ? `, and of the ${failed.length} that failed, with the error` : ''}`,
});

const next = [];
const named = new Set();
for (const step of [...(facts?.next ?? []), ...explained.next]) {
  // A resource `resources` lists says there what it holds: only the one to read first is a step too.
  if (step.read !== undefined && step.read !== first && seen.has(step.read)) continue;
  const key = step.read ?? `${step.run} ${JSON.stringify(step.args)}`;
  if (named.has(key)) continue;
  named.add(key);
  next.push(step);
}
next.sort((a, b) => (a.read === first ? -1 : b.read === first ? 1 : 0));
for (const { script, args: input, state } of failed) {
  if (state === 'not run') continue;
  next.push({ run: script, args: input, for: `the part this answer lacks: its run ended ${state}` });
}

const counts = { ...explained.counts };
const gaps = { ...explained.gaps };
if (facts !== undefined) {
  // The rows by table are in `tables`.
  const { counts: _rows, ...rest } = countsOf(facts);
  if (Object.keys(rest).length > 0) counts['code-facts'] = rest;
  if (facts.gaps > 0) gaps['code-facts'] = facts.gaps;
}
const allFailed = [...(explained.failed ?? []), ...failed];
/** What the stages did not read, each once; first the stages that failed here. */
const unread = [
  ...failed.map(({ script, state }) => ({ what: `not read: what ${script} answers`, why: `its run ended ${state}` })),
  ...new Map([...(explained.unread ?? []), ...(facts?.unread ?? [])].map((each) => [each.what, each])).values(),
];

return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    ...(explained.facts === undefined ? {} : { facts: explained.facts }),
    ...(facts === undefined
      ? {}
      : {
          tables: {
            overview_uri: facts.overview_uri,
            facts_uri: facts.facts_uri,
            ...(facts.gaps_uri === undefined ? {} : { gaps_uri: facts.gaps_uri }),
            rows: facts.counts,
            evidence: facts.evidence,
          },
        }),
    ...Object.fromEntries(EXPLAIN_URIS.filter((key) => explained[key] !== undefined).map((key) => [key, explained[key]])),
    runs: explained.runs + (facts === undefined ? 0 : 1),
    ...(allFailed.length > 0 ? { failed: allFailed } : {}),
    counts,
    gaps,
    runs_uri: record,
    ...(system === undefined ? {} : { system }),
    routes: ['library'],
    resources,
    next,
  },
  data,
};

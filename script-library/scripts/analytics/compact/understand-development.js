/**
 * @script understand-development
 * @description Explains an object or documents packages or a transport in one run.
 * Reads the corpus and both graphs; stores the record of its runs in a session
 * resource and returns their URIs with counts.
 * @input {
 *   "type": "object",
 *   "description": "Give one scope: a root for a report, class or function module, packages for development documentation, or a transport for its object inventory. Runs corpus and both graphs. The result names an excerpt run with its index filled in.",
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
 *       "description": "With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (function modules with their group, PERFORM … IN PROGRAM, SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step only, its outline alone, and not followed. A standard root (no namespace) has no development of its own unless packages, namespace or development say otherwise: the walk reads the root, its logical database and what the root calls, each whole; what the logical database calls is one step outside, as outlines; what the called objects call is not read."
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
 *       "description": "The development's transport requests; none by default: give them to take in the standard sources the development modifies, which are counted only by a mark of one of its requests."
 *     },
 *     "transport": {
 *       "type": "string",
 *       "description": "One transport request whose objects to document, instead of a root or packages."
 *     }
 *   },
 *   "anyOf": [{"required": ["root"]}, {"required": ["packages"]}, {"required": ["transport"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The URIs each run answered — the corpus index, its overview and the dynamic-call candidates (corpus), the call graph and its overview (call-graph), the dependency graph (dependency-graph) —, runs (how many it made), counts (each run's counts by script) and runs_uri, the record of the runs, each script with its args and its answer; system, the SAP system the runs reached, where one named it. No source text: the code is in the corpus's resources. resources lists every resource the runs wrote and the record, each with a line saying what it holds, and next the steps that read on — the corpus overview and the graphs to read, excerpt with the index filled in.",
 *   "properties": {
 *     "index_uri": {
 *       "type": "string"
 *     },
 *     "overview_uri": {
 *       "type": "string"
 *     },
 *     "candidates_uri": {
 *       "type": "string"
 *     },
 *     "call_graph_uri": {
 *       "type": "string"
 *     },
 *     "call_overview_uri": {
 *       "type": "string"
 *     },
 *     "dependency_graph_uri": {
 *       "type": "string"
 *     },
 *     "runs": {
 *       "type": "integer"
 *     },
 *     "counts": {
 *       "type": "object"
 *     },
 *     "runs_uri": {
 *       "type": "string"
 *     },
 *     "system": {
 *       "type": "string"
 *     },
 *     "stored_in": {
 *       "type": "string"
 *     },
 *     "resources": {
 *       "type": "array"
 *     },
 *     "next": {
 *       "type": "array"
 *     },
 *     "development_uri": {
 *       "type": "string",
 *       "description": "The development inventory when documenting packages."
 *     }
 *   },
 *   "required": [
 *     "index_uri",
 *     "overview_uri",
 *     "candidates_uri",
 *     "call_graph_uri",
 *     "call_overview_uri",
 *     "dependency_graph_uri",
 *     "runs",
 *     "counts",
 *     "runs_uri",
 *     "stored_in",
 *     "resources",
 *     "next"
 *   ]
 * }
 * @calls HandlerScriptRun
 * @calls ReadResource
 * @calls WriteResource
 * @runs analytics/development
 * @runs analytics/corpus
 * @runs analytics/call-graph
 * @runs analytics/dependency-graph
 * @set compact
 * @group analytics
 */

/** The analytics library: the scripts this one runs, and those its answer names. */
const LIBRARY = 'mcp-abap://library/analytics/';
/** The tool that runs a script of this set. */
const RUN_TOOL = 'HandlerScriptRun';

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** The runs made, in order: each script's URI, its args and its answer. */
const made = [];
/** The SAP system the runs reached, where one named it. */
let system;

/** The session keys this run may use: 0 .. mcp.parallelCalls - 1. */
const parallel = mcp.parallelCalls;

/**
 * Runs the library script `name` with `input`, one level down, on session
 * key `key`, and answers { script, args, ran } once it ended. A run refused
 * or not finished ends this one with its error, naming the script: the
 * message is JSON { script, state, stopped_by?, error }.
 */
async function started(name, input, key) {
  const script = `${LIBRARY}${name}.js`;
  const answer = await mcp.call(RUN_TOOL, { script_uri: script, args: input }, { session: key });
  if (answer.isError) {
    throw new Error(JSON.stringify({ script, state: 'refused', error: { message: textOf(answer) } }));
  }
  const ran = JSON.parse(textOf(answer));
  if (ran.state !== 'finished') {
    throw new Error(
      JSON.stringify({
        script,
        state: ran.state,
        ...(ran.stopped_by === undefined ? {} : { stopped_by: ran.stopped_by }),
        error: ran.error ?? null,
      }),
    );
  }
  return { script, args: input, ran };
}

/** Records a finished run in `made` and answers its result. */
function recorded({ script, args: input, ran }) {
  if (system === undefined && typeof ran.system === 'string') system = ran.system;
  made.push({ script, args: input, answer: ran.result });
  return ran.result;
}

/** Runs the library script `name` with `input` on key 0 and answers its result. */
async function run(name, input) {
  return recorded(await started(name, input, 0));
}

/**
 * Runs the scripts `runs` ([name, input] each) side by side, each on its
 * own session key — a run holds its key until it ends, so two at once need
 * two keys; with one key they run one after the other —, and answers their
 * results in the order given. They are recorded in that order, whatever
 * order they end in; when one fails, this run ends with the error of the
 * first that failed in that order, once all have ended.
 */
async function runTogether(runs) {
  const ended = await Promise.all(
    runs.map(([name, input], at) =>
      started(name, input, Math.min(at, parallel - 1)).then(
        (each) => ({ each }),
        (error) => ({ error }),
      ),
    ),
  );
  const failed = ended.find((one) => 'error' in one);
  if (failed !== undefined) throw failed.error;
  return ended.map(({ each }) => recorded(each));
}

/** An answer's counts: its numbers, and its objects of numbers (members by kind). */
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

/**
 * The answer: the record of the runs written to one resource, the URIs the
 * runs answered (`uris`), the counts of each run, every resource the runs
 * wrote and the record, and the steps that read on — each run's reads, then
 * excerpt on `index` where a corpus was read. `first`: the resource to read first.
 */
async function answer({ label, first, index, uris }) {
  const written = await mcp.call('WriteResource', {
    kind: 'transfer',
    text: JSON.stringify({ use_case: 'understand-development', runs: made }),
    description: label,
    mime_type: 'application/json',
  });
  if (written.isError) throw new Error(`WriteResource: ${textOf(written)}`);
  const record = JSON.parse(textOf(written)).uri;
  const resources = [];
  const reads = [];
  const seen = new Set();
  for (const each of made) {
    for (const resource of each.answer.resources) {
      if (seen.has(resource.uri)) continue;
      seen.add(resource.uri);
      resources.push(resource);
    }
  }
  resources.push({
    uri: record,
    holds: `the record of the ${made.length} runs: each script with its args and its answer`,
  });
  const readSeen = new Set();
  for (const each of made) {
    for (const step of each.answer.next) {
      if (step.read === undefined || readSeen.has(step.read)) continue;
      readSeen.add(step.read);
      reads.push(step);
    }
  }
  reads.sort((a, b) => (a.read === first ? -1 : b.read === first ? 1 : 0));
  const counts = {};
  for (const each of made) {
    counts[each.script.slice(LIBRARY.length, -'.js'.length)] = countsOf(each.answer);
  }
  return {
    ...uris,
    runs: made.length,
    counts,
    runs_uri: record,
    ...(system === undefined ? {} : { system }),
    stored_in: `Stored in ${resources.length} resources of this session; read ${first} first.`,
    resources,
    next: [
      ...reads,
      ...(index === undefined
        ? []
        : [
            {
              run: `${LIBRARY}excerpt.js`,
              args: { index, take: [{ pattern: '<a text the lines hold>' }] },
              for: 'the lines a point rests on, each with its unit, include and line — from the corpus, never read again from SAP',
            },
          ]),
      { read: record, for: 'the runs made, each script with its args and its whole answer' },
    ],
  };
}

const scopes = [args.root, args.packages, args.transport].filter((scope) => scope !== undefined);
if (scopes.length !== 1) throw new Error('Give one of root, packages or transport.');
if (args.transports !== undefined && args.packages === undefined) {
  throw new Error('transports: only applies with packages');
}

let label;
let corpusArgs;
let development;
if (args.packages !== undefined) {
  if (!Array.isArray(args.packages) || args.packages.length === 0) {
    throw new Error('packages: a list of at least one package is required');
  }
  development = await run('development', {
    packages: args.packages,
    ...(args.transports === undefined ? {} : { transports: args.transports }),
  });
  corpusArgs = { development: development.development_uri };
  label = `DEVC ${args.packages[0]} / development documentation`;
} else if (args.transport !== undefined) {
  corpusArgs = { transport: args.transport };
  label = `TRANSPORT ${args.transport} / development documentation`;
} else {
  corpusArgs = { root: args.root };
  label = `${args.root.type} ${args.root.name} / object explanation`;
}
const corpus = await run('corpus', corpusArgs);
// The two graphs read the corpus alone, not each other: they run side by side.
const [callGraph, dependencyGraph] = await runTogether([
  ['call-graph', { index: corpus.index_uri }],
  ['dependency-graph', { index: corpus.index_uri }],
]);

return await answer({
  label,
  first: corpus.overview_uri,
  index: corpus.index_uri,
  uris: {
    ...(development === undefined ? {} : { development_uri: development.development_uri }),
    index_uri: corpus.index_uri,
    overview_uri: corpus.overview_uri,
    candidates_uri: corpus.candidates_uri,
    call_graph_uri: callGraph.graph_uri,
    call_overview_uri: callGraph.overview_uri,
    dependency_graph_uri: dependencyGraph.graph_uri,
  },
});

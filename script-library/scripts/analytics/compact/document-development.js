/**
 * @script document-development
 * @description Documents a development in one run: runs development on its packages, corpus
 * on the development, then call-graph and dependency-graph on the corpus index;
 * stores the record of its runs in a session resource and returns the URIs each
 * run answered, with counts.
 * @input {
 *   "type": "object",
 *   "description": "Documents a development: one run that runs development on its packages (with its transport requests where given), corpus on the development it answered — its own code, its modifications and enhancements —, then call-graph and dependency-graph on the index corpus answered. The excerpt step stays the caller's: next names excerpt with the index filled in.",
 *   "properties": {
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "With packages (or beside root): the development's packages, each with its subpackages (default the root's main package; none for a standard root: SAP's packages are no development)."},
 *     "transports": {"type": "array", "items": {"type": "string"}, "description": "The development's transport requests (default those in the root's version history, where the set reads one)."}
 *   },
 *   "required": ["packages"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The URIs each run answered — the development (development), the corpus index, its overview and the dynamic-call candidates (corpus), the call graph and its overview (call-graph), the dependency graph (dependency-graph) —, runs (how many it made), counts (each run's counts by script) and runs_uri, the record of the runs, each script with its args and its answer; system, the SAP system the runs reached, where one named it. No source text: the code is in the corpus's resources. resources lists every resource the runs wrote and the record, each with a line saying what it holds, and next the steps that read on — the corpus overview, the development and the graphs to read, excerpt with the index filled in.",
 *   "properties": {
 *     "development_uri": {"type": "string"},
 *     "index_uri": {"type": "string"},
 *     "overview_uri": {"type": "string"},
 *     "candidates_uri": {"type": "string"},
 *     "call_graph_uri": {"type": "string"},
 *     "call_overview_uri": {"type": "string"},
 *     "dependency_graph_uri": {"type": "string"},
 *     "runs": {"type": "integer"},
 *     "counts": {"type": "object"},
 *     "runs_uri": {"type": "string"},
 *     "system": {"type": "string"},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"}
 *   },
 *   "required": ["development_uri", "index_uri", "overview_uri", "candidates_uri", "call_graph_uri", "call_overview_uri", "dependency_graph_uri", "runs", "counts", "runs_uri", "stored_in", "resources", "next"]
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

/**
 * Runs the library script `name` with `input`, one level down, and answers
 * its result. A run refused or not finished ends this one with its error,
 * naming the script: the message is JSON { script, state, stopped_by?, error }.
 */
async function run(name, input) {
  const script = `${LIBRARY}${name}.js`;
  const answer = await mcp.call(RUN_TOOL, { script_uri: script, args: input });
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
  if (system === undefined && typeof ran.system === 'string') system = ran.system;
  made.push({ script, args: input, answer: ran.result });
  return ran.result;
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
    text: JSON.stringify({ use_case: 'document-development', runs: made }),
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

if (!Array.isArray(args.packages) || args.packages.length === 0) {
  throw new Error('packages: a list of at least one package is required');
}

// The transports only where given: a set that reads no version history
// (compact) has none to default to, and development defaults them itself.
const development = await run('development', {
  packages: args.packages,
  ...(args.transports === undefined ? {} : { transports: args.transports }),
});
const corpus = await run('corpus', { development: development.development_uri });
const callGraph = await run('call-graph', { index: corpus.index_uri });
const dependencyGraph = await run('dependency-graph', { index: corpus.index_uri });

return await answer({
  label: `DEVC ${args.packages[0]} / development documentation`,
  first: corpus.overview_uri,
  index: corpus.index_uri,
  uris: {
    development_uri: development.development_uri,
    index_uri: corpus.index_uri,
    overview_uri: corpus.overview_uri,
    candidates_uri: corpus.candidates_uri,
    call_graph_uri: callGraph.graph_uri,
    call_overview_uri: callGraph.overview_uri,
    dependency_graph_uri: dependencyGraph.graph_uri,
  },
});

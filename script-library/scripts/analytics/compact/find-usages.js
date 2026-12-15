/**
 * @script find-usages
 * @description Finds where objects are used in one run: runs impact on the targets, their
 * direct users only; stores the record of its runs in a session resource and
 * returns the URI of the reverse graph, with counts.
 * @input {
 *   "type": "object",
 *   "description": "Finds where objects are used: one run that runs impact on the targets with depth 1 — their direct users, each use with its using object, its package, and the include, line and statement it is on.",
 *   "properties": {
 *     "targets": {"type": "array", "items": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}}, "required": ["type", "name"]}, "description": "With targets: the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search)."}
 *   },
 *   "required": ["targets"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The URI of the reverse dependency graph (impact), runs (how many it made), counts (the run's counts by script) and runs_uri, the record of the run, the script with its args and its answer; system, the SAP system the run reached, where one named it. No source text. resources lists every resource the run wrote and the record, each with a line saying what it holds, and next the steps that read on — the reverse graph to read.",
 *   "properties": {
 *     "graph_uri": {"type": "string"},
 *     "runs": {"type": "integer"},
 *     "counts": {"type": "object"},
 *     "runs_uri": {"type": "string"},
 *     "system": {"type": "string"},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"}
 *   },
 *   "required": ["graph_uri", "runs", "counts", "runs_uri", "stored_in", "resources", "next"]
 * }
 * @calls HandlerScriptRun
 * @calls ReadResource
 * @calls WriteResource
 * @runs analytics/impact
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
    text: JSON.stringify({ use_case: 'find-usages', runs: made }),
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

if (!Array.isArray(args.targets) || args.targets.length === 0) {
  throw new Error('targets: a list of at least one target is required');
}

const impact = await run('impact', { targets: args.targets, depth: 1 });

const [target] = args.targets;
return await answer({
  label: `${target.type} ${target.name}${args.targets.length > 1 ? ` and ${args.targets.length - 1} more` : ''} / usages`,
  first: impact.graph_uri,
  uris: { graph_uri: impact.graph_uri },
});

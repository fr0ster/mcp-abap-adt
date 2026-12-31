/**
 * @script examine-change
 * @description Assesses a change from a root and its corpus, or lists direct users
 * for given targets: answers who uses it, inside the development and outside, and what is
 * not known; stores the uses and the record of its runs in session resources.
 * @input {
 *   "type": "object",
 *   "description": "Give root for a change assessment or targets to list their direct users only. With root it runs corpus on the object, then impact on its index; read first what the answer names first — the overview of the uses, or the uses of the one object —, then use excerpt on the index for evidence. With targets it runs impact directly with depth 1: each use is a row with its include, line and line of code where its place is known; a use lacking a place (a use outside code, a line SAP left out) has the user alone, and the gaps say which lines are missing. Where impact fails, the corpus URIs stand with failed and gaps, as development-overview has them.",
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
 *     "depth": {
 *       "type": "integer",
 *       "description": "At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed)."
 *     },
 *     "targets": {
 *       "type": "array",
 *       "items": {
 *         "type": "object",
 *         "properties": {
 *           "type": {
 *             "type": "string"
 *           },
 *           "name": {
 *             "type": "string"
 *           }
 *         },
 *         "required": [
 *           "type",
 *           "name"
 *         ]
 *       },
 *       "description": "With targets: the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search)."
 *     }
 *   },
 *   "anyOf": [{"required": ["root"]}, {"required": ["targets"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { uses }, those impact answers: { target, uses } each, one row per use with its line of code. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. The facts a reader needs first (facts) and the URIs each run answered — the corpus index, its overview and the dynamic-call candidates (corpus), the whole record of the uses, the reverse dependency graph (graph_uri, only where impact finished and the store took it whole; graph_parts, its parts in order, where the store refused it whole) —, runs (how many it made), counts (each run's counts by script), gaps (how many each run states), failed (each run that failed, with its error: its URIs are absent, the other runs' results stand; where the first run fails there is no answer but its error) and runs_uri, the record of the runs, each script with its args and the summary of its answer; system, the SAP system the runs reached, where one named it. No source text: the code is in the corpus's resources. resources lists every resource the runs wrote and the record, each with a line saying what it holds, and next the steps that read on — the uses with their lines of code and the corpus overview to read, excerpt with the index filled in.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "facts": {"type": "object", "description": "What a reader needs first, as facts, read from what the runs stored: change (the object to change, with the development's modifications in it; { asked_for, unread } where it was not read; with targets the targets), direct_users (in_development each by name with its package and number of uses; in_modifications the standard objects that use it in lines the development modified; outside by type and package with the number of users and uses, one alone by its name), users_further (those further away, counted by hop), users_of_the_rest_of_the_corpus (those of the other objects of the corpus), evidence (what the list of users rests on) and not_known (in words: the uses in a literal alone, the calls whose target only a run knows). Whatever is counted names in all the URI that holds each one."},
 *         "index_uri": {"type": "string"},
 *         "overview_uri": {"type": "string"},
 *         "candidates_uri": {"type": "string"},
 *         "graph_uri": {"type": "string"},
 *         "graph_parts": {"type": "array"},
 *         "runs": {"type": "integer"},
 *         "failed": {"type": "array", "description": "Only where a run failed: each { script, args, state, stopped_by, error }; the URIs of that run are absent, the other runs' stand."},
 *         "gaps": {"type": "object", "description": "How many gaps each run states, by script: what it could not read; the gaps themselves are in its resource."},
 *         "counts": {"type": "object"},
 *         "runs_uri": {"type": "string"},
 *         "system": {"type": "string"},
 *         "routes": {"type": "array", "items": {"enum": ["library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["runs", "counts", "gaps", "runs_uri", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"uses": {"type": "array"}}, "required": ["uses"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Assesses a change to an object: who uses it, inside its development and outside, from a corpus and its reverse dependency graph.
 * @calls HandlerScript run
 * @calls HandlerResource read
 * @calls HandlerResource write
 * @runs analysis/corpus
 * @runs analysis/impact
 * @stores corpus-index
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
/** The data of each run, by its script. */
const data = {};
/** The runs that failed: each script's URI, its args, how it ended and its error. */
const failed = [];
/** The SAP system the runs reached, where one named it. */
let system;

/**
 * Runs the library script `name` with `input`, one level down, and answers
 * { script, args, ran } once it ended; a run refused or not finished,
 * { script, args, failure }: { state, stopped_by?, error }.
 */
async function started(name, input) {
  const script = `${LIBRARY}${name}.js`;
  const answer = await mcp.call(RUN_TOOL, { action: 'run', runs: [{ script_uri: script, args: input }] });
  if (answer.isError) {
    return { script, args: input, failure: { state: 'refused', error: { message: textOf(answer) } } };
  }
  const [ran] = JSON.parse(textOf(answer)).runs;
  if (ran.state !== 'finished') {
    return {
      script,
      args: input,
      failure: {
        state: ran.state,
        ...(ran.stopped_by === undefined ? {} : { stopped_by: ran.stopped_by }),
        error: ran.error ?? null,
      },
    };
  }
  return { script, args: input, ran };
}

/** Records a run in `made` and answers its result; one that failed goes to `failed`, and has none. */
function recorded({ script, args: input, ran, failure }) {
  if (failure !== undefined) {
    failed.push({ script, args: input, ...failure });
    return undefined;
  }
  if (system === undefined && typeof ran.system === 'string') system = ran.system;
  // The record keeps the summary alone: the data is in the resources it names.
  made.push({ script, args: input, answer: ran.result.summary });
  data[script.slice(LIBRARY.length, -'.js'.length)] = ran.result.data;
  return ran.result.summary;
}

/**
 * Ends this run with the error of the stage that failed where no run has
 * finished: there is no result to answer. The message is JSON
 * { script, state, stopped_by?, error }.
 */
function endWithNothing() {
  const [first] = failed;
  if (made.length > 0 || first === undefined) return;
  const { args: _given, ...error } = first;
  throw new Error(JSON.stringify(error));
}

/** Runs the library script `name` with `input` and answers its result; undefined where it failed. */
async function run(name, input) {
  return recorded(await started(name, input));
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

/** The JSON of a resource of this session. */
async function stored(uri) {
  const read = await mcp.call('HandlerResource', { action: 'read', uri }, { session: 0 });
  if (read.isError) throw new Error(`HandlerResource read: ${textOf(read)}`);
  return JSON.parse(JSON.parse(textOf(read)).text);
}

/** `items` by the key `keyOf` gives each, in their order. */
function groupedBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

/** A text of XML without its escapes: the five named ones and the numbered. */
function unescaped(text) {
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text
    .split('&')
    .map((part, at) => {
      const end = part.indexOf(';');
      if (at === 0 || end === -1) return at === 0 ? part : `&${part}`;
      const name = part.slice(0, end);
      const code = name.startsWith('#x') ? Number.parseInt(name.slice(2), 16) : name.startsWith('#') ? Number.parseInt(name.slice(1), 10) : Number.NaN;
      const sign = NAMED[name] ?? (Number.isNaN(code) ? `&${name};` : String.fromCodePoint(code));
      return sign + part.slice(end + 1);
    })
    .join('');
}

/** The message in SAP's exception document `xml`, undefined where the text holds none. */
function messageIn(xml) {
  for (const name of ['localizedMessage', 'message']) {
    const start = xml.indexOf(`<${name}`);
    const open = start === -1 ? -1 : xml.indexOf('>', start);
    const end = open === -1 ? -1 : xml.indexOf(`</${name}>`, open);
    if (end !== -1 && xml.slice(open + 1, end).trim() !== '') return unescaped(xml.slice(open + 1, end)).trim();
  }
  return undefined;
}

/**
 * Why something was not read, as a sentence: what `text` says before a tool's
 * failure, then SAP's own message out of it, in place of the failure's JSON
 * or SAP's exception document.
 */
function sapWords(text) {
  const brace = text.indexOf('{');
  const at = brace === -1 ? text.indexOf('<') : brace;
  if (at === -1) return text;
  const own = text.slice(at).split('\n')[0];
  let failure;
  try {
    failure = JSON.parse(own);
  } catch {
    const said = messageIn(text.slice(at));
    return said === undefined ? text : text.slice(0, at) + said;
  }
  const plain = (each) => (typeof each === 'string' && each !== '' ? (messageIn(each) ?? (each.startsWith('<') ? undefined : each)) : undefined);
  const said = (failure.messages ?? []).map((each) => plain(each.text)).filter((each) => each !== undefined);
  const words = said.length > 0 ? said.join('; ') : (messageIn(String(failure.raw_body ?? '')) ?? plain(failure.message) ?? (failure.status === undefined ? undefined : `SAP answered ${failure.status}`));
  return words === undefined ? text : text.slice(0, at) + words;
}

/** A gap in words: what it is of, and why. */
function wordsOf(gap) {
  const of =
    gap.target ?? [gap.object_type, gap.object_name ?? gap.name ?? gap.package ?? gap.transport].filter((each) => each !== undefined && each !== null).join(' ');
  const part = gap.user ?? gap.part;
  return `${of === '' ? '' : `${of}${part ? `, ${part}` : ''}: `}${sapWords(gap.message)}`;
}

/** Why the root `asked` ({ type, name }) of the corpus `index` was not read, in words: the gaps of it, else all of them. */
function unreadWords(index, asked) {
  const own = index.gaps.filter((gap) => (gap.object_name ?? gap.name) === asked.name);
  return own.length > 0 ? own.map((gap) => sapWords(gap.message)) : [`no object was read for it; the gaps of the corpus: ${index.gaps.map(wordsOf).join('; ') || 'none'}`];
}

/** The lists of the reverse dependency graph a part may hold a piece of. */
const GRAPH_LISTS = new Set(['nodes', 'edges', 'gaps']);

/**
 * The reverse dependency graph the run `impact` stored: read whole where it
 * is stored whole; else its parts in order, the record without its uses
 * first (or without its nodes, gaps and uses), then the pieces of each list,
 * each list joined in order; a list with no item has no piece.
 */
async function reverseGraphOf(impact) {
  if (impact.graph_uri !== undefined) return stored(impact.graph_uri);
  const graph = Object.fromEntries([...GRAPH_LISTS].map((name) => [name, []]));
  for (const uri of impact.graph_parts) {
    const { first: _first, last: _last, ...part } = await stored(uri);
    for (const [name, value] of Object.entries(part)) graph[name] = GRAPH_LISTS.has(name) ? [...graph[name], ...value] : value;
  }
  return graph;
}

/**
 * The content a reader needs first, from what the runs stored: facts, no
 * judgement. The objects to change, their direct users — inside the
 * development each by name, outside it by type and package, one alone by
 * name —, the users further away counted by hop, and what is not known.
 */
async function factsOf({ corpus, impact }) {
  const index = corpus === undefined ? undefined : await stored(corpus.index_uri);
  const graph = impact === undefined ? undefined : await reverseGraphOf(impact);
  /** Where the record is read: its URI, else its first part. */
  const recordUri = impact?.graph_uri ?? impact?.graph_parts[0];
  const root = index?.objects.find((object) => object.depth === 0);
  const asked = index?.scope.root;
  const facts = {};
  /** The development's modifications of the standard object `type` `name`: how many blocks, of which requests, and where they are read. */
  const modifications = (index?.objects ?? []).filter((object) => object.modifications !== undefined);
  const blocksOf = (found) => ({
    blocks: found.reduce((sum, object) => sum + object.modifications.length, 0),
    requests: [...new Set(found.flatMap((object) => object.modifications.map((block) => block.request)))],
    uris: found.map((object) => object.uri),
  });
  if (root === undefined && asked !== undefined) {
    // The root was not read: what was asked for, and why there is nothing of it.
    facts.change = { asked_for: `${asked.type} ${asked.name}`, unread: unreadWords(index, asked) };
  }
  if (root !== undefined) {
    const main = `${root.object_type.slice(0, 4)} ${root.object_name}`;
    const own = modifications.filter(
      (object) => object.object_name === root.object_name || object.modifications.some((block) => block.held_by.some(({ unit }) => unit.startsWith(`${main} / `))),
    );
    facts.change = {
      ...(asked.name === root.object_name ? {} : { asked_for: `${asked.type} ${asked.name}` }),
      type: root.object_type,
      name: root.object_name,
      package: root.package,
      description: asked.short_text ?? null,
      ...(own.length === 0 ? {} : { modifications: blocksOf(own) }),
      uri: root.uri,
    };
  }
  if (graph !== undefined) {
    const nodeOf = new Map(graph.nodes.map((node) => [node.id, node]));
    const starts = graph.nodes.filter((node) => node.depth === 0);
    // A function group is used by its modules; a module asked for, by itself.
    const module = root !== undefined && asked.name !== root.object_name ? asked.name : undefined;
    const isChanged = (node) =>
      root === undefined ||
      (root.object_type === 'FUGR/F'
        ? node.name.startsWith(`${root.object_name}|`) && (module === undefined || node.name === `${root.object_name}|${module}`)
        : node.type === root.object_type && node.name === root.object_name);
    const changed = starts.filter(isChanged).map((node) => node.id);
    if (asked === undefined) facts.change = starts.map(({ type, name }) => ({ type, name }));
    const edgesOf = groupedBy(graph.edges, (edge) => edge.target);

    const hops = [];
    const seen = new Set(changed);
    let level = changed;
    while (level.length > 0) {
      const users = groupedBy(level.flatMap((id) => edgesOf.get(id) ?? []).filter((edge) => !seen.has(edge.user)), (edge) => edge.user);
      for (const id of users.keys()) seen.add(id);
      level = [...users.keys()];
      if (level.length > 0) hops.push(users);
    }
    const [direct = new Map(), ...further] = hops;
    const users = [...direct].map(([id, edges]) => {
      const { type, name } = nodeOf.get(id);
      const modified = edges.filter((edge) => edge.in_development).length;
      return { type, name, package: edges[0].package, uses: edges.length, inside: nodeOf.get(id).in_development, modified };
    });
    const entry = ({ inside: _inside, modified: _modified, ...user }) => user;
    /** The standard objects that use it in lines the development modified there. */
    const modifying = users.filter((user) => !user.inside && user.modified > 0);
    const where = impact.overview_uri ?? impact.uses_uri;
    facts.direct_users = {
      in_development: users.filter((user) => user.inside).map(entry),
      ...(modifying.length === 0 ? {} : { in_modifications: modifying.map(({ type, name, package: pkg, modified }) => ({ type, name, package: pkg, uses: modified })) }),
      outside: [...groupedBy(users.filter((user) => !user.inside), (user) => JSON.stringify([user.type, user.package]))].map(([, group]) =>
        group.length === 1 ? entry(group[0]) : { type: group[0].type, package: group[0].package, users: group.length, uses: group.reduce((sum, user) => sum + user.uses, 0) },
      ),
      ...(where === undefined || users.length === 0 ? {} : { all: where }),
    };
    facts.users_further = {
      by_hop: further.map((found, at) => ({ hop: at + 2, users: found.size, in_development: [...found.keys()].filter((id) => nodeOf.get(id).in_development).length })),
      all: recordUri,
    };
    const others = new Set(graph.edges.map((edge) => edge.user).filter((id) => !seen.has(id)));
    if (others.size > 0) facts.users_of_the_rest_of_the_corpus = { users: others.size, all: where };
    facts.evidence = impact.evidence;
  }
  facts.not_known = {
    ...(impact?.cautions === undefined ? {} : { cautions: impact.cautions }),
    ...(corpus === undefined || corpus.candidates === 0
      ? {}
      : { dynamic_calls: `${corpus.candidates} ${corpus.candidates === 1 ? 'call in the corpus has' : 'calls in the corpus have'} a target only a run knows: it may reach the changed object, and no where-used list holds them`, dynamic_calls_uri: corpus.candidates_uri }),
    all: impact?.gaps_uri ?? recordUri ?? corpus.index_uri,
  };
  return facts;
}

/** What the runs did not read, for the head of the answer: each once, SAP's failures in words; first the runs that failed. */
function unreadOfRuns(runs) {
  const all = runs.flatMap((each) => each.unread ?? []).map(({ what, why }) => ({ what, why: sapWords(why) }));
  return [
    ...failed.map(({ script, state }) => ({ what: `not read: what ${script} answers`, why: `its run ended ${state}` })),
    ...new Map(all.map((each) => [JSON.stringify(each), each])).values(),
  ];
}

/**
 * The answer: what was not read, the facts, the record of the runs written to one resource, the URIs the
 * runs answered (`uris`), the counts of each run, every resource the runs
 * wrote and the record, and the steps that read on — each run's reads, each
 * failed run to make again, then excerpt on `index` where a corpus was read. `first`: the resource to read first.
 */
async function answer({ label, first, index, uris, facts }) {
  const written = await mcp.call('HandlerResource', {
    action: 'write',
    kind: 'transfer',
    text: JSON.stringify({ use_case: 'examine-change', runs: made, ...(failed.length > 0 ? { failed } : {}) }),
    description: label,
    mime_type: 'application/json',
  });
  if (written.isError) throw new Error(`HandlerResource write: ${textOf(written)}`);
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
    holds: `the record of the ${made.length} runs: each script with its args and the summary of its answer${failed.length > 0 ? `, and of the ${failed.length} that failed, with the error` : ''}`,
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
  const gaps = {};
  for (const each of made) {
    const name = each.script.slice(LIBRARY.length, -'.js'.length);
    counts[name] = countsOf(each.answer);
    if (counts[name].gaps > 0) gaps[name] = counts[name].gaps;
  }
  const unread = unreadOfRuns(made.map((each) => each.answer));
  return {
    summary: {
      ...(unread.length === 0 ? {} : { unread }),
      ...(facts === undefined ? {} : { facts }),
      ...uris,
      runs: made.length,
      ...(failed.length > 0 ? { failed } : {}),
      counts,
      gaps,
      runs_uri: record,
      ...(system === undefined ? {} : { system }),
      routes: ['library'],
      resources,
      next: [
        ...reads,
        ...failed.map(({ script, args: input, state }) => ({
          run: script,
          args: input,
          for: `the part this answer lacks: its run ended ${state}`,
        })),
        ...(index === undefined
          ? []
          : [
              {
                run: `${LIBRARY}excerpt.js`,
                args: { index, take: [{ pattern: '<a text the lines hold>' }] },
                for: 'the lines a point rests on, each with its unit, include and line — from the corpus, never read again from SAP',
              },
            ]),
        { read: record, for: 'the runs made, each script with its args and the summary of its answer' },
      ],
    },
    data: { uses: data.impact?.uses ?? [] },
  };
}

/** The URIs of the reverse dependency graph `impact` stored: the graph, else its parts. */
const graphUris = (impact) => (impact.graph_uri === undefined ? { graph_parts: impact.graph_parts } : { graph_uri: impact.graph_uri });

if ((args.root === undefined) === (args.targets === undefined)) {
  throw new Error('Give one of root or targets.');
}
if (args.targets !== undefined) {
  if (!Array.isArray(args.targets) || args.targets.length === 0) {
    throw new Error('targets: a list of at least one object is required');
  }
  if (args.depth !== undefined) throw new Error('depth: only applies with root');
  const impact = await run('impact', { targets: args.targets, depth: 1 });
  endWithNothing();
  const target = args.targets[0];
  return await answer({
    label: `${target.type} ${target.name}${args.targets.length > 1 ? ` and ${args.targets.length - 1} more` : ''} / usages`,
    first: impact.next[0].read,
    facts: await factsOf({ impact }),
    uris: graphUris(impact),
  });
}

const corpus = await run('corpus', { root: args.root });
endWithNothing();
const impact = await run('impact', {
  index: corpus.index_uri,
  ...(args.depth === undefined ? {} : { depth: args.depth }),
});

return await answer({
  label: `${args.root.type} ${args.root.name} / change impact`,
  first: impact?.next[0].read ?? corpus.overview_uri,
  index: corpus.index_uri,
  facts: await factsOf({ corpus, impact }),
  uris: {
    index_uri: corpus.index_uri,
    overview_uri: corpus.overview_uri,
    candidates_uri: corpus.candidates_uri,
    ...(impact === undefined ? {} : graphUris(impact)),
  },
});

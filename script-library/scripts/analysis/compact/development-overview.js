/**
 * @script development-overview
 * @description Gives the overview of an object, of packages or of a transport in one run: what it
 * is, what it consists of (units by kind, sources, the standard objects it modifies), its entry
 * points, what it uses inside its development and outside, what enhances it, and what was not read.
 * How: reads the code from SAP once, from an object along its references hop by hop, of packages or a
 * transport object by object, and builds the call and the dependency graph from it. It takes no
 * statement apart: what the code reads, checks and puts out is collect-facts'; stores what it read
 * in session resources.
 * @input {
 *   "type": "object",
 *   "description": "Give one scope: a root for a report, class or function module, packages for a development, or a transport for its objects. Runs corpus and both graphs. The result names an excerpt run with its index filled in. With packages the script runs development and passes its inventory to corpus; a transport goes to corpus directly. A run that fails leaves the others' results standing: failed names it, and next has the step that runs it again.",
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
 *       "description": "With root only: at most this many hops of references from the root, as corpus takes it (0 reads the root with its includes alone); absent, the walk goes on to the full closure inside the development."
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
 *       "description": "One transport request whose objects to read, instead of a root or packages."
 *     }
 *   },
 *   "anyOf": [{"required": ["root"]}, {"required": ["packages"]}, {"required": ["transport"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { objects }, the corpus's: each object with its role, its URI and what it holds. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. The facts a reader needs first (facts) and the URIs each run answered — the corpus index, its overview and the dynamic-call candidates (corpus), the call graph and its overview (call-graph), the dependency graph and its overview (dependency-graph; a graph the store refused whole has no URI of its own, its overview holds it) —, runs (how many it made), counts (each run's counts by script), gaps (how many each run states), failed (each run that failed, with its error: its URIs are absent, the other runs' results stand; where the first run fails there is no answer but its error) and runs_uri, the record of the runs, each script with its args and the summary of its answer; system, the SAP system the runs reached, where one named it. No source text: the code is in the corpus's resources. resources lists every resource the runs wrote and the record, each with a line saying what it holds, and next the steps that read on — the corpus overview and the graphs to read, excerpt with the index filled in.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "facts": {"type": "object", "description": "What a reader needs first, as facts, read from what the runs stored; absent where the corpus failed. With root: object (type, name, package, description), consists_of (its units by kind, named, its sources with their lines, and modifications: the standard objects the development modifies, with their blocks counted, their requests and the URI to read them), superclass and interfaces of a class, entry_points (a program's events, a group's function modules, a class's public methods, those it implements of its interfaces too), uses (the objects its code names outside itself, by type, in the development and outside; by_what_it_reaches counts those of the other objects by type and package) and enhanced_by (the enhancements that hook into it, each with the URIs of its code; { known, not_known } where a list of them was not read, not_known saying why). For a root that was not read: object { asked_for, unread }, why. With packages or transport: of, consists_of (modifications too), entry_points, uses_outside and enhanced_by, counted by type and package. other_enhancements counts the rest. changes_elsewhere, with a root alone: what the root's development changes in objects the root does not reach, counted, its modifications named with their blocks and requests; their code is not read (give packages, and transports, to read them). not_known says in words what was not found, and how many calls have a target only a run knows. Whatever is counted names in all the URI that holds each one."},
 *         "index_uri": {"type": "string"},
 *         "overview_uri": {"type": "string"},
 *         "candidates_uri": {"type": "string"},
 *         "call_graph_uri": {"type": "string"},
 *         "call_overview_uri": {"type": "string"},
 *         "dependency_graph_uri": {"type": "string"},
 *         "dependency_overview_uri": {"type": "string"},
 *         "runs": {"type": "integer"},
 *         "failed": {"type": "array", "description": "Only where a run failed: each { script, args, state, stopped_by, error }; the URIs of that run are absent, the other runs' stand."},
 *         "gaps": {"type": "object", "description": "How many gaps each run states, by script: what it could not read; the gaps themselves are in its resource."},
 *         "counts": {"type": "object"},
 *         "runs_uri": {"type": "string"},
 *         "system": {"type": "string"},
 *         "routes": {"type": "array", "items": {"enum": ["library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"},
 *         "development_uri": {"type": "string", "description": "The development inventory when documenting packages."}
 *       },
 *       "required": ["runs", "counts", "gaps", "runs_uri", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"objects": {"type": "array"}}, "required": ["objects"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Gives the overview of an object, packages or a transport: what it is, consists of and uses, where it starts, what enhances it, and what is unknown.
 * @calls HandlerScript run
 * @calls HandlerResource read
 * @calls HandlerResource write
 * @runs analysis/development
 * @runs analysis/corpus
 * @runs analysis/call-graph
 * @runs analysis/dependency-graph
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
/** The data of each run, by its script. */
const data = {};
/** The runs that failed: each script's URI, its args, how it ended and its error. */
const failed = [];
/** The SAP system the runs reached, where one named it. */
let system;

/** The session keys this run may use: 0 .. mcp.parallelCalls - 1. */
const parallel = mcp.parallelCalls;

/**
 * Runs the library script `name` with `input`, one level down, on session
 * key `key`, and answers { script, args, ran } once it ended; a run refused
 * or not finished, { script, args, failure }: { state, stopped_by?, error }.
 */
async function started(name, input, key) {
  const script = `${LIBRARY}${name}.js`;
  const answer = await mcp.call(RUN_TOOL, { action: 'run', runs: [{ script_uri: script, args: input }] }, { session: key });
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

/** Runs the library script `name` with `input` on key 0 and answers its result; undefined where it failed. */
async function run(name, input) {
  return recorded(await started(name, input, 0));
}

/**
 * Runs the scripts `runs` ([name, input] each) side by side, each on its
 * own session key — a run holds its key until it ends, so two at once need
 * two keys; with one key they run one after the other —, and answers their
 * results in the order given, undefined for one that failed: it does not
 * take the others' results with it. They are recorded in that order,
 * whatever order they end in.
 */
async function runTogether(runs) {
  const ended = await Promise.all(runs.map(([name, input], at) => started(name, input, Math.min(at, parallel - 1))));
  return ended.map(recorded);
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

/**
 * The dependency graph the run `graphRun` stored ({ nodes, edges }): read
 * whole where it is stored whole; else put together from its overview and
 * its slices, each edge from the slice of the object it starts at, in the
 * graph's order; a slice stored in pieces is read piece by piece.
 */
async function dependencyGraphOf(graphRun) {
  if (graphRun.graph_uri !== undefined) return stored(graphRun.graph_uri);
  const overview = await stored(graphRun.overview_uri);
  const sliced = overview.objects.filter((object) => object.slice !== null);
  const slices = [];
  for (const object of sliced) {
    const slice = await stored(object.slice.uri);
    if (slice.parts === undefined) slices.push(slice);
    else for (const uri of slice.parts) slices.push(await stored(uri));
  }
  return {
    nodes: overview.objects.map(({ slice, ...node }) => node),
    edges: slices
      .flatMap((slice) => slice.uses ?? [])
      .sort((a, b) => a.at - b.at)
      .map(({ at, ...edge }) => edge),
  };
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

/** Objects ({ type, package, in_development? }) by these, with their number. */
const countedObjects = (objects) =>
  [...groupedBy(objects, (each) => JSON.stringify([each.type, each.package ?? null, each.in_development ?? null])).values()].map((group) => ({
    type: group[0].type,
    package: group[0].package ?? null,
    ...(group[0].in_development === undefined ? {} : { in_development: group[0].in_development }),
    objects: group.length,
  }));

/** The names of `nodes` by their type; one the code names without its type is a class or an interface. */
function namesByType(nodes) {
  const names = {};
  for (const [type, group] of groupedBy(nodes, (node) => node.type ?? 'CLAS or INTF')) names[type] = group.map((node) => node.name);
  return names;
}

/** What calls an object of these types from outside it, by the level of its units; a class's and an interface's public methods come from its definition. */
const ENTRY_LEVELS = { PROG: 'event', FUGR: 'function' };

/**
 * The content a reader needs first, from what the runs stored: facts, no
 * judgement. An object is named one by one inside the root; what lies beyond
 * it, and the objects of packages or a transport, are counted by type and
 * package, with the URI (`all`) that holds each of them.
 */
async function factsOf({ corpus, development, dependencyGraph }) {
  const index = await stored(corpus.index_uri);
  const held = development === undefined ? undefined : await stored(development.development_uri);
  const graph = dependencyGraph === undefined ? undefined : await dependencyGraphOf(dependencyGraph);
  /** Where the uses are read whole: the graph, else its overview. */
  const usesUri = dependencyGraph?.graph_uri ?? dependencyGraph?.overview_uri;
  const root = args.root === undefined ? undefined : index.objects.find((object) => object.depth === 0);
  const idOf = (object) => `${object.object_type.slice(0, 4)} ${object.object_name}`;
  const rootId = root === undefined ? undefined : idOf(root);
  const packageOf = new Map(index.objects.map((object) => [idOf(object), object.package]));
  const entryOf = (object) => ({ type: object.object_type, name: object.object_name, package: object.package });
  const facts = {};
  /** The names of the root's own sources. */
  const sources = new Set();

  /** What the development modifies in standard objects: each with its marked blocks, their requests and the URI that says where each is read. */
  const modifiedIn = (objects) =>
    objects
      .filter((object) => object.modifications !== undefined)
      .map((object) => ({ ...entryOf(object), blocks: object.modifications.length, requests: [...new Set(object.modifications.map((block) => block.request))], uri: object.uri }));
  const modified = modifiedIn(index.objects);
  const modifications = modified.length === 0 ? {} : { modifications: modified };

  if (root === undefined && args.root !== undefined) {
    // The root was not read: what was asked for, and why there is nothing of it.
    const asked = index.scope.root;
    facts.object = { asked_for: `${asked.type} ${asked.name}`, unread: unreadWords(index, asked) };
    if (modified.length > 0) facts.consists_of = modifications;
  } else if (root !== undefined) {
    const asked = index.scope.root;
    facts.object = {
      ...(asked.name === root.object_name ? {} : { asked_for: `${asked.type} ${asked.name}` }),
      ...entryOf(root),
      description: asked.short_text ?? null,
      uri: root.uri,
    };
    const own = await stored(root.uri);
    for (const { name } of own.sources) sources.add(name);
    const units = {};
    for (const [level, group] of groupedBy(own.units.filter((unit) => unit.level !== 'declarations'), (unit) => unit.level)) {
      units[level] = group.map((unit) => (unit.class === undefined || unit.class === root.object_name ? unit.name : `${unit.class}=>${unit.name}`));
    }
    facts.consists_of = { units, sources: own.sources, ...modifications };
    if (root.logical_database !== undefined) facts.logical_database = { name: root.logical_database, program: root.logical_database_program };
    const definition = graph?.nodes.find((node) => node.id === rootId)?.definition;
    if (definition !== undefined) {
      facts.superclass = definition.superclass;
      facts.interfaces = definition.interfaces;
    }
    const level = ENTRY_LEVELS[rootId.slice(0, 4)];
    facts.entry_points =
      level !== undefined
        ? `${(units[level] ?? []).length} ${level} units, named in consists_of`
        : definition === undefined
          ? 'not known: the code read holds no definition of it'
          : { public_methods: definition.public_methods };
  } else {
    facts.of =
      held === undefined
        ? { transport: args.transport }
        : { packages: args.packages.map((name) => ({ name, description: held.package_texts[String(name).toUpperCase()] ?? null })), with_subpackages: held.development.packages.length };
    const members =
      held === undefined
        ? [...index.objects.filter((object) => object.kind === undefined).map(entryOf), ...index.unread.map(({ type, name }) => ({ type, name }))]
        : held.members.filter((member) => member.kind === 'own').map(entryOf);
    // Its own enhancements are its objects too; one that hooks into several objects counts once.
    const ownHooks = [...new Map(index.objects.filter((object) => object.kind === 'enhancement' && object.in_development === true).map((object) => [object.object_name, entryOf(object)])).values()];
    facts.consists_of = { objects: countedObjects([...members, ...ownHooks]), ...modifications, all: held === undefined ? corpus.index_uri : development.development_uri };
    if (graph !== undefined) {
      const nodes = graph.nodes.filter((node) => node.in_corpus && node.in_development);
      const unitsOf = (type) => nodes.filter((node) => node.type === type && node.units?.[ENTRY_LEVELS[type]] > 0);
      const total = (type) => unitsOf(type).reduce((sum, node) => sum + node.units[ENTRY_LEVELS[type]], 0);
      const defined = nodes.filter((node) => node.definition !== undefined);
      facts.entry_points = {
        programs_with_events: unitsOf('PROG').length,
        function_modules: total('FUGR'),
        public_methods: defined.reduce((sum, node) => sum + node.definition.public_methods.length, 0),
        all: usesUri,
      };
    }
  }

  if (graph !== undefined) {
    const nodeOf = new Map(graph.nodes.map((node) => [node.id, node]));
    const missing = new Set((index.not_followed ?? []).map((each) => each.name));
    const isMissing = (node) => node.unread === true || (!node.in_corpus && missing.has(node.name));
    /** The edges of a use written in code — a plug-in's to its host and a BAdI's to its class are none —, without the root's to its own includes. */
    const uses = graph.edges.filter((edge) => edge.sites.length > 0 && !(edge.from === rootId && edge.kinds.every((kind) => kind === 'include') && sources.has(nodeOf.get(edge.to).name)));
    const reached = uses.map((edge) => ({ ...edge, node: nodeOf.get(edge.to) })).filter(({ node }) => !isMissing(node));
    const outside = ({ node }) => node.in_development !== true;
    const beyond = (edges) =>
      countedObjects(
        [...new Map(edges.map(({ node }) => [node.id, { type: node.type ?? 'CLAS or INTF', package: packageOf.get(node.id) ?? null, in_development: node.in_development === true }])).values()],
      );
    if (root !== undefined) {
      const direct = reached.filter((edge) => edge.from === rootId);
      const further = reached.filter((edge) => edge.from !== rootId && edge.to !== rootId);
      facts.uses = {
        in_development: namesByType(direct.filter((edge) => !outside(edge)).map(({ node }) => node)),
        outside: namesByType(direct.filter(outside).map(({ node }) => node)),
        ...(further.length === 0 ? {} : { by_what_it_reaches: beyond(further) }),
        all: usesUri,
      };
    } else if (args.root === undefined) {
      facts.uses_outside = { objects: beyond(reached.filter((edge) => (nodeOf.get(edge.from).in_development === true || edge.in_development === true) && outside(edge))), all: usesUri };
    }
  }

  const enhancements = index.objects.filter((object) => object.kind === 'enhancement');
  /** The enhancements, each once with the URIs of what it holds: one that hooks in at several places is an object of the corpus per place. */
  const hooksOf = (objects) => {
    const hooks = new Map();
    for (const object of objects) {
      const key = `${object.object_type} ${object.object_name}`;
      if (!hooks.has(key)) hooks.set(key, { ...entryOf(object), in_development: object.in_development, uris: [] });
      hooks.get(key).uris.push(object.uri);
    }
    return [...hooks.values()];
  };
  const rootKey = root === undefined ? undefined : `${root.object_type} ${root.object_name}`;
  const ownKeys = new Set(index.objects.filter((object) => object.kind === undefined && object.in_development === true).map((object) => `${object.object_type} ${object.object_name}`));
  const enhancedOwn = enhancements.filter((object) => (root === undefined ? ownKeys.has(object.changes) : object.changes === rootKey));
  // Where SAP's list of what hooks in was not read, the list here is not the whole answer: an empty one is not "none".
  const listsUnread = index.gaps.filter(
    (gap) =>
      (gap.code === 'include_enhancements_unread' || gap.code === 'enhancements_unread') &&
      (root === undefined ? ownKeys.has(`${gap.object_type} ${gap.object_name}`) : gap.object_name === root.object_name),
  );
  const reasons = [...new Set(listsUnread.map((gap) => sapWords(gap.message)))];
  if (root !== undefined) {
    facts.enhanced_by = listsUnread.length === 0 ? hooksOf(enhancedOwn) : { known: hooksOf(enhancedOwn), not_known: reasons };
  } else if (args.root === undefined) {
    facts.enhanced_by = {
      objects: countedObjects(enhancedOwn.map(entryOf)),
      ...(listsUnread.length === 0 ? {} : { not_known: { objects: new Set(listsUnread.map((gap) => `${gap.object_type} ${gap.object_name}`)).size, why: reasons } }),
      all: corpus.overview_uri,
    };
  }
  const others = enhancements.filter((object) => !enhancedOwn.includes(object));
  if (others.length > 0) {
    facts.other_enhancements = { objects: countedObjects(others.map(entryOf)), all: corpus.overview_uri };
  }

  if (index.changes_elsewhere !== undefined) {
    // Changes of the root's development in objects the root does not reach.
    const known = modifiedIn(index.changes_elsewhere);
    facts.changes_elsewhere = {
      objects: countedObjects(index.changes_elsewhere.map(entryOf)),
      ...(known.length === 0 ? {} : { modifications: known }),
      all: corpus.index_uri,
    };
  }

  facts.not_known = {
    ...((index.not_followed ?? []).length === 0
      ? {}
      : { not_found: groupedNames(index.not_followed, rootKey) }),
    ...(corpus.candidates === 0 ? {} : { dynamic_calls: `${corpus.candidates} ${corpus.candidates === 1 ? 'call has a target' : 'calls have a target'} only a run knows`, dynamic_calls_uri: corpus.candidates_uri }),
    all: corpus.index_uri,
  };
  return facts;
}

/** The names the code uses and no search found: each the root names, and the number of the others. */
function groupedNames(found, rootKey) {
  const named = [...new Set(found.filter((each) => each.from === rootKey).map((each) => each.name))];
  const others = new Set(found.filter((each) => each.from !== rootKey).map((each) => each.name)).size;
  return { by_the_root: named, by_others: others };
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
    text: JSON.stringify({ use_case: 'development-overview', runs: made, ...(failed.length > 0 ? { failed } : {}) }),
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
    data: { objects: data.corpus?.objects ?? [] },
  };
}

const scopes = [args.root, args.packages, args.transport].filter((scope) => scope !== undefined);
if (scopes.length !== 1) throw new Error('Give one of root, packages or transport.');
if (args.transports !== undefined && args.packages === undefined) {
  throw new Error('transports: only applies with packages');
}
if (args.depth !== undefined && args.root === undefined) {
  throw new Error('depth: only applies with root');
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
  endWithNothing();
  corpusArgs = { development: development.development_uri };
  label = `DEVC ${args.packages[0]} / development documentation`;
} else if (args.transport !== undefined) {
  corpusArgs = { transport: args.transport };
  label = `TRANSPORT ${args.transport} / development documentation`;
} else {
  corpusArgs = { root: args.root, ...(args.depth === undefined ? {} : { depth: args.depth }) };
  label = `${args.root.type} ${args.root.name} / object explanation`;
}
const corpus = await run('corpus', corpusArgs);
endWithNothing();
// The two graphs read the corpus alone, not each other: they run side by side.
const [callGraph, dependencyGraph] =
  corpus === undefined
    ? []
    : await runTogether([
        ['call-graph', { index: corpus.index_uri }],
        ['dependency-graph', { index: corpus.index_uri }],
      ]);

return await answer({
  label,
  first: corpus?.overview_uri ?? development.development_uri,
  index: corpus?.index_uri,
  facts: corpus === undefined ? undefined : await factsOf({ corpus, development, dependencyGraph }),
  uris: {
    ...(development === undefined ? {} : { development_uri: development.development_uri }),
    ...(corpus === undefined
      ? {}
      : { index_uri: corpus.index_uri, overview_uri: corpus.overview_uri, candidates_uri: corpus.candidates_uri }),
    ...(callGraph === undefined
      ? {}
      : { ...(callGraph.graph_uri === undefined ? {} : { call_graph_uri: callGraph.graph_uri }), call_overview_uri: callGraph.overview_uri }),
    ...(dependencyGraph === undefined
      ? {}
      : {
          ...(dependencyGraph.graph_uri === undefined ? {} : { dependency_graph_uri: dependencyGraph.graph_uri }),
          dependency_overview_uri: dependencyGraph.overview_uri,
        }),
  },
});

/**
 * @script impact
 * @description Reverse dependency graph of a corpus or targets: what uses them,
 * with call sites; stores it in a session resource, returns its URI.
 * @input {
 *   "type": "object",
 *   "description": "The reverse dependency graph — the impact of a development: what uses the objects of a corpus, or of a list of targets, and what uses those, up to the full closure; each use with its using object, its package, and the include, line and statement it is on.",
 *   "properties": {
 *     "index": {"type": "string", "description": "With index: the URI of a corpus index (index_uri): the classes, interfaces, programs and function groups' function modules of its development are the targets (a standard object it read only to explain them — called, or an outline one step outside — is not). Give this or targets."},
 *     "targets": {"type": "array", "items": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}}, "required": ["type", "name"]}, "description": "With targets: the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search)."},
 *     "development": {"type": "string", "description": "The URI of the development the walk stays in (development.js's development_uri, or a corpus index with one); default the index's, else the one around the first target, from packages, transports and namespace — the scope, given in its place. A user inside it is followed to the closure; a user outside it is shown with its call site, and its own users are not searched."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "With a scope: the development's packages, each with its subpackages (default the first target's main package; none for a standard target)."},
 *     "transports": {"type": "array", "items": {"type": "string"}, "description": "With a scope: the development's transport requests (default those in the first target's version history, where the set reads one)."},
 *     "namespace": {"type": "string", "description": "With a scope: the development's namespace (default the first target's)."},
 *     "depth": {"type": "integer", "description": "At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed)."}
 *   },
 *   "anyOf": [{"required": ["index"]}, {"required": ["targets"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The URI of the graph resource and its counts. The graph is JSON { targets, development, nodes, edges, gaps, by_depth } (by_depth: the targets and users of each hop), each edge { target, user, package, include, line, statement }; read it with ReadResource. The judgement of the impact is the reader's. Beside the counts, resources lists each resource it wrote with a line saying what it holds, and next the steps that read on — a resource to read, or a script to run with its arguments ready.",
 *   "properties": {
 *     "graph_uri": {"type": "string"},
 *     "targets": {"type": "integer"},
 *     "users": {"type": "integer"},
 *     "edges": {"type": "integer"},
 *     "gaps": {"type": "integer"},
 *     "boundary": {"type": "integer"},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"}
 *   },
 *   "required": ["graph_uri", "targets", "users", "edges", "gaps", "boundary", "stored_in", "resources", "next"]
 * }
 * @calls ReadResource
 * @calls GetWhereUsed
 * @calls DescribeByList
 * @calls GetPackage
 * @calls ReadTransportObjects
 * @calls GetObjectVersions
 * @calls WriteResource
 * @set core
 * @group analytics
 */

/** The session keys the script uses: 0 .. mcp.parallelCalls - 1, the run's bound. */
const parallel = mcp.parallelCalls;
if ((args.index === undefined) === (args.targets === undefined)) {
  throw new Error('give index or targets, one of them');
}
const depthLimit = args.depth;
if (depthLimit !== undefined && (!Number.isInteger(depthLimit) || depthLimit < 1)) {
  throw new Error('depth must be a whole number of at least 1');
}

// ---- calls and resources -------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer: its structured data, else its text as JSON. Throws on an error. */
async function call(tool, input, key) {
  const answer = await mcp.call(tool, input, { session: key });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    if (structured.kind !== 'answer') {
      throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    }
    return structured.data;
  }
  return JSON.parse(textOf(answer));
}

/**
 * Runs `work(item, key)` over `items` on keys 0..parallel-1; results in
 * order. `fromTop`: the lanes take the keys from the last down, so work
 * started beside another lane set (which starts at key 0) meets it only
 * when both need every key.
 */
async function inLanes(items, work, fromTop = false) {
  const results = new Array(items.length);
  let next = 0;
  const lane = async (key) => {
    while (next < items.length) {
      const at = next;
      next += 1;
      results[at] = await work(items[at], key);
    }
  };
  const lanes = [];
  for (let at = 0; at < Math.min(parallel, items.length); at += 1) {
    lanes.push(lane(fromTop ? parallel - 1 - at : at));
  }
  await Promise.all(lanes);
  return results;
}

/** The last session key: where work beside key 0's runs. With one key, key 0. */
const lastKey = parallel - 1;

/**
 * Awaits every one of `promises` — work run side by side — and answers
 * their values in order; when one failed, throws the error of the first
 * that failed in that order, once all have ended: no partial answer.
 */
async function together(promises) {
  const ended = await Promise.all(
    promises.map((promise) =>
      promise.then(
        (value) => ({ value }),
        (error) => ({ error }),
      ),
    ),
  );
  const failed = ended.find((each) => 'error' in each);
  if (failed !== undefined) throw failed.error;
  return ended.map((each) => each.value);
}

// ---- names and their objects ------------------------------------------------

/** The group of a function module, from its URI (`…/groups/<group>/fmodules/…`). */
function groupOf(item) {
  const parts = String(item.uri ?? '').split('/');
  const at = parts.indexOf('groups');
  return at === -1 || parts[at + 1] === undefined ? undefined : decodeURIComponent(parts[at + 1]).toUpperCase();
}

/** What a hit names for a wanted name: a function module's group, an object, or a class or an interface; undefined for none. */
function targetOfHit(search, hits) {
  const packageOf = (hit) => (typeof hit.package === 'string' && hit.package !== '' ? { package: hit.package } : {});
  if (search.how === 'function') {
    const hit = hits.find((each) => each.object_type === 'FUGR/FF');
    const group = hit === undefined ? undefined : groupOf(hit);
    return group === undefined ? undefined : { type: 'FUGR/F', name: group, ...packageOf(hit) };
  }
  if (search.how === 'object') {
    // A main type (ENHO) names every subtype of it.
    const hit = hits.find((each) => each.object_type === search.type || String(each.object_type ?? '').startsWith(`${search.type}/`));
    return hit === undefined ? undefined : { type: search.type, name: search.name, ...packageOf(hit) };
  }
  const hit = hits.find((each) => each.object_type === 'CLAS/OC' || each.object_type === 'INTF/OI');
  return hit === undefined ? undefined : { type: hit.object_type, name: hit.object_name, ...packageOf(hit) };
}

/** The type a search of `search` asks for. */
function typeOfSearch(search) {
  if (search.how === 'function') return 'FUGR/FF';
  if (search.how === 'object') return search.type;
  return undefined;
}

/** The packages of `objects` ({ type, name }), found by the set's search: a map `TYPE NAME` → package. */
async function packagesOf(objects) {
  const found = new Map();
  const answers = await resolveAll(objects.map((object) => ({ how: 'object', type: object.type, name: object.name })));
  for (const answer of answers) {
    if (answer.target?.package !== undefined) found.set(`${answer.wanted.type} ${answer.wanted.name}`, answer.target.package);
  }
  return found;
}

/** The object types a transport's R3TR entries read, and a class's LIMU parts. */
const READ_TYPES = { CLAS: 'CLAS/OC', INTF: 'INTF/OI', PROG: 'PROG/P', FUGR: 'FUGR/F' };
const CLASS_PARTS = new Set(['METH', 'CPUB', 'CPRO', 'CPRI', 'CLSD', 'CINC', 'CDEF', 'CLAS']);

/**
 * Each wanted name's object, the names of one hop described in one call
 * (`DescribeByList`, the set's batch form): `{ wanted, target }`, target
 * undefined where nothing of that name was found; `{ wanted, failed }` for
 * every name when the call failed. On the caller's session key `key`, 0 by
 * default: a lane's search waits behind no other lane's.
 */
async function resolveAll(searches, key = 0) {
  if (searches.length === 0) return [];
  let entries;
  try {
    const answer = await mcp.call(
      'DescribeByList',
      {
        objects: searches.map((search) => ({
          name: search.name,
          ...(typeOfSearch(search) === undefined ? {} : { type: typeOfSearch(search) }),
        })),
        detail: 'medium',
      },
      { session: key },
    );
    if (answer.isError) throw new Error(`DescribeByList: ${textOf(answer)}`);
    entries = answer.content
      .filter((entry) => entry.type === 'text')
      .map((entry) => JSON.parse(entry.text));
  } catch (error) {
    const failed = String(error?.message ?? error);
    return searches.map((search) => ({ wanted: search, failed }));
  }
  // Each entry: { name, results: [ { adtcore:objectReferences: { adtcore:objectReference } } ] }.
  const hitsByName = new Map();
  for (const entry of entries) {
    const hits = [];
    for (const result of entry.results ?? []) {
      const found = result?.['adtcore:objectReferences']?.['adtcore:objectReference'];
      for (const reference of Array.isArray(found) ? found : found === undefined ? [] : [found]) {
        const fields = reference?.['@'] ?? {};
        hits.push({
          object_type: fields['adtcore:type'],
          object_name: String(fields['adtcore:name'] ?? '').toUpperCase(),
          uri: fields['adtcore:uri'],
          package: fields['adtcore:packageName'],
        });
      }
    }
    const name = String(entry.name ?? '').toUpperCase();
    hitsByName.set(name, [...(hitsByName.get(name) ?? []), ...hits]);
  }
  return searches.map((search) => ({
    wanted: search,
    target: targetOfHit(
      search,
      (hitsByName.get(search.name) ?? []).filter((hit) => hit.object_name === search.name),
    ),
  }));
}

// ---- the development: what is inside, and where the walk stops ----------------

/**
 * A package's facts, read once: { type, super, subpackages }. A package
 * nobody can read is taken as having no super package and no subpackages.
 */
const packageFacts = new Map();
/** What the development could not read: a package, a request. */
const developmentGaps = [];
async function packageOf(name, key) {
  if (packageFacts.has(name)) return packageFacts.get(name);
  let facts;
  try {
    const read = await call(
    'GetPackage',
      { package_name: name, detail: 'medium' },
      key,
    );
    const metadata = read.metadata ?? read;
    facts = {
      type: String(metadata.package_type ?? '').toLowerCase(),
      super: metadata.super_package ? String(metadata.super_package).toUpperCase() : undefined,
      subpackages: (metadata.sub_packages ?? [])
        .map((sub) => String(sub.name ?? '').toUpperCase())
        .filter((sub) => sub !== ''),
    };
  } catch (error) {
    facts = { type: '', super: undefined, subpackages: [], gap: { package: name, code: 'package_unread', message: String(error?.message ?? error) } };
  }
  packageFacts.set(name, facts);
  return facts;
}

/**
 * `facts` once its gap, where its read failed, is listed: a caller lists
 * the gaps of the reads it made in its own order, not the order they end in.
 */
function listedGap(facts) {
  if (facts.gap !== undefined) {
    developmentGaps.push(facts.gap);
    facts.gap = undefined;
  }
  return facts;
}

/**
 * The main package above `name`: climbing super packages while the super
 * package is not a structure package; a main package stops the climb.
 */
async function mainPackageOf(name) {
  let current = name;
  for (;;) {
    const facts = listedGap(await packageOf(current, 0));
    if (facts.type === 'main' || facts.super === undefined) return current;
    const above = listedGap(await packageOf(facts.super, 0));
    if (above.type === 'structure') return current;
    current = facts.super;
  }
}

/** `roots` with all their subpackages, each package read once, the reads of one level in parallel. */
async function hierarchyOf(roots) {
  const all = new Set();
  let level = roots.filter((name) => !all.has(name));
  for (const name of level) all.add(name);
  while (level.length > 0) {
    const facts = await inLanes(level, (name, key) => packageOf(name, key));
    const next = [];
    for (const each of facts) {
      listedGap(each);
      for (const sub of each.subpackages) {
        if (!all.has(sub)) {
          all.add(sub);
          next.push(sub);
        }
      }
    }
    level = next;
  }
  return all;
}

/** An object name's namespace: `/NS/` for a name in one, `Z` or `Y` for a customer name, else none (standard). */
function namespaceOf(name) {
  if (name.startsWith('/')) {
    const end = name.indexOf('/', 1);
    return end === -1 ? undefined : name.slice(0, end + 1);
  }
  if (name.startsWith('Z') || name.startsWith('Y')) return name[0];
  return undefined;
}

/** Every entry of the development's requests, as they list it: { pgmid, type, name, request }. */
const requestEntries = [];

/**
 * The objects of a transport, as the corpus reads them: { objects, entries },
 * each object { type, name }, a function module's group found by a search;
 * `entries` the request's entries as it lists them.
 */
async function transportObjects(number, key) {
  const read = await call(
    'ReadTransportObjects',
    { transport_number: number, detail: 'medium' },
    key,
  );
  const objects = [];
  const entries = [];
  for (const entry of read.objects ?? []) {
    const pgmid = String(entry.pgmid ?? 'R3TR').toUpperCase();
    const type = String(entry.type ?? '').toUpperCase();
    const name = String(entry.name ?? '').toUpperCase();
    entries.push({ pgmid, type, name, request: number });
    if (pgmid === 'R3TR' && READ_TYPES[type] !== undefined) objects.push({ type: READ_TYPES[type], name });
    else if (pgmid === 'LIMU' && CLASS_PARTS.has(type)) objects.push({ type: 'CLAS/OC', name: name.slice(0, 30).trim() });
    else if (pgmid === 'LIMU' && type === 'FUNC') objects.push({ type: 'FUNC', name });
  }
  const functions = objects.filter((object) => object.type === 'FUNC');
  for (const answer of await resolveAll(functions.map((object) => ({ how: 'function', name: object.name })), key)) {
    if (answer.target !== undefined) objects.push({ type: answer.target.type, name: answer.target.name });
  }
  return { objects: objects.filter((object) => object.type !== 'FUNC'), entries };
}

/**
 * The development around `root` ({ type, name, package }), each part the
 * caller's where given (`given`: { packages, transports, namespace }):
 * the package hierarchy (the root's main package with its subpackages),
 * the namespace (the root's), and the objects of its transport requests
 * (the requests in the root's version history, where the set reads one).
 */
async function developmentOf(root, given) {
  const namespace = given?.namespace !== undefined ? String(given.namespace).toUpperCase() : namespaceOf(root.name);
  // The package hierarchy and the requests need nothing of each other: the
  // two branches run side by side, the requests' on the keys from the top.
  const packageBranch = async () => {
    if (Array.isArray(given?.packages)) {
      return hierarchyOf(given.packages.map((name) => String(name).toUpperCase()));
    }
    if (root.package !== undefined && namespace !== undefined) {
      return hierarchyOf([await mainPackageOf(root.package)]);
    }
    // A standard root (no namespace) has no development of its own: SAP's
    // packages are not one, so none is taken and no standard object is inside.
    return new Set();
  };
  const transportBranch = async () => {
    const numbers = Array.isArray(given?.transports)
      ? given.transports.map((number) => String(number).toUpperCase())
      : await transportsOf(root);
    const read = await inLanes(
      numbers,
      async (number, key) => {
        try {
          return await transportObjects(number, key);
        } catch (error) {
          return { objects: [], entries: [], gap: { transport: number, code: 'transport_unread', message: String(error?.message ?? error) } };
        }
      },
      true,
    );
    // The entries and the gaps in the requests' order, not the order their reads end in.
    for (const each of read) {
      requestEntries.push(...each.entries);
      if (each.gap !== undefined) developmentGaps.push(each.gap);
    }
    return { numbers, objects: read.map((each) => each.objects) };
  };
  const start = developmentGaps.length;
  const [packages, { numbers: transports, objects: lists }] = await together([packageBranch(), transportBranch()]);
  // The gaps in the order one branch after the other gives them: the
  // packages' first, then the requests', whichever branch ended first.
  const added = developmentGaps.splice(start);
  developmentGaps.push(
    ...added.filter((gap) => gap.package !== undefined),
    ...added.filter((gap) => gap.package === undefined),
  );
  const requested = new Set();
  for (const list of lists) {
    for (const object of list) requested.add(`${object.type} ${object.name}`);
  }
  return { packages, namespace, transports, requested, verdicts: new Map() };
}

/**
 * Whether an object ({ type, name, package }) is inside `development`: in
 * its package hierarchy, or in one of its requests and in its namespace —
 * an object merely locked in a request with the development's is not.
 */
function inside(development, object) {
  if (object.package !== undefined && object.package !== null && development.packages.has(String(object.package).toUpperCase())) {
    return true;
  }
  if (development.namespace === undefined || !object.name.startsWith(development.namespace)) return false;
  return development.requested.has(`${object.type} ${object.name}`);
}

/** The development as the index keeps it. */
const developmentEntry = (development) => ({
  packages: [...development.packages].sort(),
  namespace: development.namespace ?? null,
  transports: development.transports,
  requested: [...development.requested].sort(),
});

/** The requests in the root's version history (GetObjectVersions): none for a type without one. */
async function transportsOf(root) {
  const kinds = { 'CLAS/OC': 'class', 'INTF/OI': 'interface', 'PROG/P': 'program' };
  const kind = kinds[root.type];
  if (kind === undefined) return [];
  try {
    const read = await call('GetObjectVersions', { object_type: kind, object_name: root.name, detail: 'medium' }, lastKey);
    return [
      ...new Set(
        (read.versions ?? [])
          .map((version) => String(version.transportRequest ?? '').toUpperCase())
          .filter((number) => number !== ''),
      ),
    ];
  } catch (error) {
    developmentGaps.push({ object: `${root.type} ${root.name}`, code: 'versions_unread', message: String(error?.message ?? error) });
    return [];
  }
}

/**
 * The development a URI names: the `development` of a development
 * resource (development.js) or of a corpus index, with the requests its
 * marks were checked against and the entries of its requests, where it
 * keeps them.
 */
async function developmentFrom(uri) {
  const read = JSON.parse((await call('ReadResource', { uri }, 0)).text);
  const entry = read.development;
  if (entry === undefined || entry === null) throw new Error(`${uri}: this resource names no development`);
  for (const each of read.request_entries ?? []) requestEntries.push(each);
  return {
    packages: new Set(entry.packages),
    namespace: entry.namespace ?? undefined,
    transports: entry.transports,
    requested: new Set(entry.requested),
    verdicts: new Map(Object.entries(read.requests_checked ?? {})),
    name: read.name,
    members: read.members ?? [],
  };
}

/**
 * The development the args name around `root` ({ type, name, package }):
 * the one `development` (a URI) names, else computed here from `packages`,
 * `transports` and `namespace`, each defaulting to the root's.
 */
async function developmentArg(root) {
  if (args.development !== undefined) return developmentFrom(String(args.development));
  return developmentOf(root, { packages: args.packages, transports: args.transports, namespace: args.namespace });
}


// ---- the targets ------------------------------------------------------------

/** The types where-used is asked for, by what a caller names. */
const TARGET_TYPES = { CLAS: 'CLAS/OC', INTF: 'INTF/OI', PROG: 'PROG/P', FUNC: 'FUGR/FF' };

/** A where-used target: { object_type, object_name }, a function module as GROUP|FM. */
const targetKey = (target) => `${target.object_type} ${target.object_name}`;

/** The user types followed in turn: those whose own users where-used reads. */
const FOLLOWED = new Set(['CLAS/OC', 'INTF/OI', 'PROG/P', 'PROG/I', 'FUGR/FF', 'TABL/DS', 'TABL/DT', 'TTYP/DA', 'DTEL/DE', 'DDLS/DF']);

let label;
const roots = [];
let indexDevelopment;
if (args.index !== undefined) {
  const index = JSON.parse((await call('ReadResource', { uri: args.index }, 0)).text);
  label = index.corpus;
  indexDevelopment = index.development;
  // The corpus's own objects (in its development) and what its development
  // changes: an object read only to explain them — a standard object it
  // calls, read whole or as an outline — is no target; its users are not
  // the corpus's.
  const read = index.objects.filter((object) => object.in_development === true || object.kind !== undefined);
  const groups = read.filter((object) => object.object_type === 'FUGR/F');
  const groupData = await inLanes(groups, async (object, key) =>
    JSON.parse((await call('ReadResource', { uri: object.uri }, key)).text),
  );
  for (const object of read) {
    if (object.object_type === 'FUGR/F') continue;
    roots.push({ object_type: object.object_type, object_name: object.object_name });
  }
  groupData.forEach((data, at) => {
    for (const unit of data.units) {
      if (unit.level === 'function') {
        roots.push({ object_type: 'FUGR/FF', object_name: `${groups[at].object_name}|${unit.name}` });
      }
    }
  });
} else {
  const unresolved = [];
  for (const given of args.targets) {
    const type = TARGET_TYPES[String(given.type).toUpperCase()] ?? String(given.type).toUpperCase();
    const name = String(given.name).toUpperCase();
    if (type === 'FUGR/FF' && !name.includes('|')) {
      if (given.group !== undefined) {
        roots.push({ object_type: type, object_name: `${String(given.group).toUpperCase()}|${name}` });
      } else unresolved.push(name);
    } else {
      roots.push({ object_type: type, object_name: name });
    }
  }
  for (const answer of await resolveAll(unresolved.map((name) => ({ how: 'function', name })))) {
    if (answer.target === undefined) {
      throw new Error(`${answer.wanted.name}: ${answer.failed ?? 'no function module of that name was found'}`);
    }
    roots.push({ object_type: 'FUGR/FF', object_name: `${answer.target.name}|${answer.wanted.name}` });
  }
  const [first] = roots;
  label =
    first === undefined
      ? 'no targets'
      : `${first.object_type.slice(0, 4)} ${first.object_name}${roots.length > 1 ? ` and ${roots.length - 1} more` : ''}`;
}

// ---- the first hop's users, asked at once ------------------------------------------

/** Whether the walk reaches hop `depth`. */
const reaches = (depth) => depthLimit === undefined || depth <= depthLimit;

/**
 * The users of every target of `level`: { queried, gaps }, `queried` each
 * target with its query, in the level's order. The level is cut into as
 * many contiguous chunks as there are keys for it, one where-used call per
 * chunk, the chunks' calls side by side on the keys from the top: where
 * the destination has no communication batch the server reads a call's
 * targets one after the other, so one call per key divides that. A failed
 * call is a gap per target of its chunk; an answer without its queries
 * fails the run.
 */
async function whereUsedOf(level) {
  const width = Math.min(parallel, level.length);
  const chunks = [];
  for (let at = 0; at < width; at += 1) {
    chunks.push(level.slice(Math.floor((at * level.length) / width), Math.floor(((at + 1) * level.length) / width)));
  }
  const answered = await inLanes(
    chunks,
    async (chunk, key) => {
      let answer;
      try {
        answer = await call(
          'GetWhereUsed',
          { objects: chunk.map((target) => ({ object_type: target.object_type, object_name: target.object_name })), detail: 'medium' },
          key,
        );
      } catch (error) {
        return {
          queried: [],
          gaps: chunk.map((target) => ({ target: targetKey(target), code: 'where_used_failed', message: String(error?.message ?? error) })),
        };
      }
      // Read outside the try: an answer without its queries fails the run, as
      // it did before; only a failed call is a gap.
      return { queried: chunk.map((target, at) => ({ target, query: answer.queries[at] })), gaps: [] };
    },
    true,
  );
  return { queried: answered.flatMap((each) => each.queried), gaps: answered.flatMap((each) => each.gaps) };
}

// Hop 1's where-used needs the targets alone, not the development: it is
// sent now, and the development is worked out while it runs.
const firstAsked = roots.length > 0 && reaches(1) ? whereUsedOf(roots) : undefined;

// ---- the development --------------------------------------------------------------

let development;
if (args.development !== undefined) {
  development = await developmentFrom(String(args.development));
} else if (args.packages === undefined && args.transports === undefined && args.namespace === undefined && indexDevelopment !== undefined && indexDevelopment !== null) {
  development = {
    packages: new Set(indexDevelopment.packages),
    namespace: indexDevelopment.namespace ?? undefined,
    transports: indexDevelopment.transports,
    requested: new Set(indexDevelopment.requested),
    verdicts: new Map(),
  };
} else {
  const [first] = roots;
  const anchor =
    first === undefined
      ? undefined
      : first.object_type === 'FUGR/FF'
        ? { type: 'FUGR/F', name: first.object_name.slice(0, first.object_name.indexOf('|')) }
        : { type: first.object_type, name: first.object_name };
  if (anchor !== undefined) {
    const found = await packagesOf([anchor]);
    development = await developmentArg({ ...anchor, package: found.get(`${anchor.type} ${anchor.name}`) });
  } else {
    development = { packages: new Set(), namespace: undefined, transports: [], requested: new Set(), verdicts: new Map() };
  }
}

/** Whether a user of an answer is inside the development: a function module by its group. */
function userInside(item) {
  const group = item.object_type === 'FUGR/FF' ? (item.parent_name ?? item.parent?.object_name ?? groupOf(item)) : undefined;
  return inside(development, {
    type: group === undefined ? item.object_type : 'FUGR/F',
    name: String(group ?? item.object_name).toUpperCase(),
    package: item.package,
  });
}

// ---- the walk over the users ------------------------------------------------------

/** A user of an answer as a where-used target: a function module as GROUP|FM. */
function asTarget(item) {
  if (item.object_type === 'FUGR/FF') {
    const group = item.parent_name ?? item.parent?.object_name ?? groupOf(item);
    return group === undefined ? undefined : { object_type: 'FUGR/FF', object_name: `${String(group).toUpperCase()}|${item.object_name}` };
  }
  return { object_type: item.object_type, object_name: item.object_name };
}

/** The include and the line of a snippet's URI (`…/source/main#start=L,C;…`). */
function placeOfSnippet(uri) {
  const text = String(uri ?? '');
  const hash = text.indexOf('#');
  if (hash === -1) return { include: text === '' ? null : text, line: null };
  const start = text.indexOf('start=', hash);
  const line = start === -1 ? null : Number.parseInt(text.slice(start + 6), 10);
  return { include: text.slice(0, hash), line: Number.isInteger(line) ? line : null };
}

const nodes = new Map();
const edges = [];
const gaps = [];
const byDepth = [];
const visited = new Set();
for (const root of roots) {
  visited.add(targetKey(root));
  nodes.set(targetKey(root), {
    id: targetKey(root),
    type: root.object_type,
    name: root.object_name,
    package: null,
    depth: 0,
    in_development: true,
    boundary: false,
  });
}

// Hop by hop: a hop's users come from its where-used answer alone, so the
// next hop's where-used is sent while this hop's lines are read; the
// answers are taken in hop order, so nodes, edges and gaps keep the order
// one hop after the other gives them.
let level = roots;
let depth = 1;
let asked = firstAsked;
while (asked !== undefined) {
  const { queried, gaps: unanswered } = await asked;
  gaps.push(...unanswered);
  const pairs = [];
  queried.forEach(({ target, query }) => {
    for (const error of query.errors ?? []) {
      gaps.push({ target: targetKey(target), code: error.code, message: error.message });
    }
    const seen = new Set();
    for (const item of query.items) {
      if (item.role !== 'result' || !item.object_type || !item.object_name) continue;
      const key = `${item.object_type} ${item.object_name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ target, user: item });
    }
  });
  // Each use's lines: where-used inside the one using object, the line it is on.
  const linesRead = inLanes(pairs, async ({ target, user }, key) => {
    try {
      const inside = await call(
        'GetWhereUsed',
        { object_type: target.object_type, object_name: target.object_name, in_object: { object_type: user.object_type, object_name: user.object_name }, detail: 'medium' },
        key,
      );
      return { lines: inside.queries?.[0]?.items ?? [] };
    } catch (error) {
      return { failed: String(error?.message ?? error) };
    }
  });
  const next = new Map();
  const usersAt = new Set();
  const userIds = pairs.map(({ user }) => {
    const userTarget = asTarget(user);
    const userId = userTarget === undefined ? `${user.object_type} ${user.object_name}` : targetKey(userTarget);
    usersAt.add(userId);
    const within = userInside(user);
    if (!nodes.has(userId)) {
      nodes.set(userId, {
        id: userId,
        type: user.object_type,
        name: userTarget?.object_name ?? user.object_name,
        package: user.package ?? null,
        depth,
        in_development: within,
        boundary: !within,
      });
    }
    // A user outside the development is shown with its call site; its own users are not searched.
    if (within && userTarget !== undefined && FOLLOWED.has(userTarget.object_type) && !visited.has(userId)) {
      visited.add(userId);
      next.set(userId, userTarget);
    }
    return userId;
  });
  byDepth.push({ depth, targets: level.length, users: usersAt.size });
  level = [...next.values()];
  depth += 1;
  asked = level.length > 0 && reaches(depth) ? whereUsedOf(level) : undefined;
  const lines = await linesRead;
  pairs.forEach(({ target, user }, at) => {
    const userId = userIds[at];
    const found = lines[at];
    if (found.failed !== undefined) {
      gaps.push({ target: targetKey(target), user: userId, code: 'in_object_failed', message: found.failed });
    }
    const sites = (found.lines ?? []).filter((item) => item.code !== undefined || item.snippet !== undefined);
    if (sites.length === 0) {
      edges.push({ target: targetKey(target), user: userId, package: user.package ?? null, include: null, line: null, statement: null });
    }
    for (const site of sites) {
      const place = placeOfSnippet(site.snippet?.uri);
      edges.push({ target: targetKey(target), user: userId, package: user.package ?? null, include: place.include, line: place.line, statement: site.code ?? site.snippet?.content?.trim() ?? null });
    }
  });
}

const graph = {
  targets: label,
  development: developmentEntry(development),
  nodes: [...nodes.values()],
  edges,
  gaps: [...gaps, ...developmentGaps],
  by_depth: byDepth,
};
const saved = await call(
  'WriteResource',
  {
    kind: 'transfer',
    text: JSON.stringify(graph),
    description: `${label} / reverse dependency graph`,
    mime_type: 'application/json',
  },
  0,
);

// The answer names what is stored and how to read it (README, "What a script answers").
return {
  graph_uri: saved.uri,
  targets: roots.length,
  users: nodes.size - roots.length,
  edges: edges.length,
  gaps: graph.gaps.length,
  boundary: [...nodes.values()].filter((node) => node.boundary).length,
  stored_in: `Stored in 1 resources of this session; read ${saved.uri} first.`,
  resources: [
    {
      uri: saved.uri,
      holds: `the reverse dependency graph: ${roots.length} targets, ${nodes.size - roots.length} users, ${edges.length} uses, each { target, user, package, include, line, statement }`,
    },
  ],
  next: [
    {
      read: saved.uri,
      for: 'every use of a target with its line and statement — the where-used lists are not read again',
    },
  ],
};

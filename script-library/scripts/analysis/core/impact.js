/**
 * @script impact
 * @description Reverse dependency graph of a corpus or targets: what uses them,
 * with call sites; stores it in a session resource, returns its URI.
 * @input {
 *   "type": "object",
 *   "description": "The reverse dependency graph — the impact of a development: what uses the objects of a corpus, or of a list of targets, and what uses those, up to the full closure; each use with its using object, its package, and the include, line and statement it is on. The users are SAP's where-used list; a line is found by the target's name in the user's source, so an indirect use, through a variable of the target's type, is not listed beside it. Where the source does not name the target the lines are SAP's.",
 *   "properties": {
 *     "index": {"type": "string", "description": "With index: the URI of a corpus index (index_uri): the classes, interfaces, programs and function groups' function modules of its development are the targets (a standard object it read only to explain them — called, or an outline one step outside — is not). Give this or targets."},
 *     "targets": {"type": "array", "items": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}}, "required": ["type", "name"]}, "description": "With targets: the targets, each { type, name }: type CLAS, INTF, PROG, or FUNC for a function module (its name GROUP|FM, or the group found by a search)."},
 *     "development": {"type": "string", "description": "The URI of the development the walk stays in (development.js's development_uri, or a corpus index with one); default the index's, else the one around the first target, from packages, transports and namespace — the scope, given in its place. A user inside it is followed to the closure; a user outside it is shown with its call site, and its own users are not searched."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "With a scope: the development's packages, each with its subpackages (default the first target's main package; none for a standard target)."},
 *     "transports": {"type": "array", "items": {"type": "string"}, "description": "With a scope: the development's transport requests (default those in the first target's version history in the core script; the compact script takes none by default)."},
 *     "namespace": {"type": "string", "description": "With a scope: the development's namespace (default the first target's)."},
 *     "depth": {"type": "integer", "description": "At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed)."}
 *   },
 *   "anyOf": [{"required": ["index"]}, {"required": ["targets"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The URI of the graph resource and its counts. The graph is JSON { targets, development, lines, nodes, edges, gaps, by_depth } (lines: how the lines were found; by_depth: the targets and users of each hop), each edge { target, user, package, include, line, statement, element, found_by }: found_by 'name' (the line names the target), 'sap' (SAP's own line; with an element, a method, its number may count from there) or null (a use not in code, or a gap); read it with ReadResource. The judgement of the impact is the reader's. Beside the counts, resources lists each resource it wrote with a line saying what it holds, and next the steps that read on — a resource to read, or a script to run with its arguments ready.",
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
 * @calls [CreateReadEnvelope]
 * @calls [ExecuteReadEnvelope]
 * @calls [GetClass]
 * @calls [GetInterface]
 * @calls [GetProgram]
 * @calls [GetInclude]
 * @calls [GetFunctionGroup]
 * @calls [GetFunctionInclude]
 * @calls [GetFunctionModule]
 * @calls [GetLocalDefinitions]
 * @calls [GetLocalTypes]
 * @calls [GetLocalMacros]
 * @calls [GetLocalTestClass]
 * @calls [GetTypeGroup]
 * @calls [GetDdl]
 * @calls [GetBehaviorDefinition]
 * @calls [GetMetadataExtension]
 * @calls [GetServiceDefinition]
 * @calls DescribeByList
 * @calls GetPackage
 * @calls ReadTransportObjects
 * @calls GetObjectVersions
 * @calls WriteResource
 * @set core
 * @group analysis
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

/** The data of `tool`'s answer: the structured data, else its text as JSON. Throws on an error. */
function dataOf(tool, answer) {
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

/** The data of one call of `tool` on session key `key`. Throws on an error. */
const call = async (tool, input, key) => dataOf(tool, await mcp.call(tool, input, { session: key }));

/** Runs `work(item, key)` over `items` on keys 0..parallel-1; results in order. */
async function inLanes(items, work) {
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
  for (let key = 0; key < Math.min(parallel, items.length); key += 1) {
    lanes.push(lane(key));
  }
  await Promise.all(lanes);
  return results;
}

/**
 * `items` in `count` groups, in order, each a run of neighbours, their sizes
 * differing by one at most (the first ones the larger).
 */
function balancedGroups(items, count) {
  const groups = [];
  const size = Math.floor(items.length / count);
  const larger = items.length % count;
  let start = 0;
  for (let group = 0; group < count; group += 1) {
    const end = start + size + (group < larger ? 1 : 0);
    groups.push(items.slice(start, end));
    start = end;
  }
  return groups;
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

/** The gap of an object whose package SAP refused to name: no word on whether it is inside the development. */
const packageGap = ({ type, name }, failed) => ({
  object_type: type,
  object_name: name,
  code: 'package_lookup_failed',
  message: `its package is not known, nor whether the development holds it: ${failed}`,
});

/** The packages of `objects` ({ type, name }), found by the set's search: a map `TYPE NAME` → package. A search SAP refused is a gap. */
async function packagesOf(objects) {
  const found = new Map();
  const answers = await resolveAll(objects.map((object) => ({ how: 'object', type: object.type, name: object.name })));
  for (const answer of answers) {
    if (answer.failed !== undefined) developmentGaps.push(packageGap(answer.wanted, answer.failed));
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
 * undefined where nothing of that name was found; `{ wanted, failed }` for a
 * name whose search SAP refused, and for every name when the call failed.
 */
async function resolveAll(searches) {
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
      { session: 0 },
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
  const refused = new Map();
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
    if (entry.error !== undefined) refused.set(name, `DescribeByList: ${JSON.stringify(entry.error)}`);
    hitsByName.set(name, [...(hitsByName.get(name) ?? []), ...hits]);
  }
  return searches.map((search) => {
    const target = targetOfHit(
      search,
      (hitsByName.get(search.name) ?? []).filter((hit) => hit.object_name === search.name),
    );
    return target === undefined && refused.has(search.name)
      ? { wanted: search, failed: refused.get(search.name) }
      : { wanted: search, target };
  });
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
  let level = [...new Set(roots)];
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

/** Every entry of the development's requests, as they list it: { pgmid, type, name, request, task? }. */
const requestEntries = [];

/** The gaps of a transport's answer `read`: each object SAP lists without a name or a type. */
function incompleteOf(read, number) {
  return (read.incomplete_objects ?? []).map((entry) => ({
    transport: number,
    code: 'incomplete_object',
    message: `SAP lists an object without its name or its type: ${JSON.stringify(entry)}`,
  }));
}

/**
 * The objects of the transports `numbers`, as the corpus reads them: for
 * each, in order, { objects, entries, gaps } — each object { type, name }, a
 * function module's group found by a search, one for the modules of all;
 * `entries` the request's entries as it lists them; `gaps` what it lists
 * nameless, each function module whose group was not found, or why the
 * request itself was not read.
 */
async function transportsObjects(numbers) {
  const answers = await inLanes(numbers, async (number, key) =>
    settled(
      'ReadTransportObjects',
      await mcp.call('ReadTransportObjects', { transport_number: number, detail: 'medium' }, { session: key }),
    ),
  );
  const transports = answers.map(({ read, failed }, at) => {
    const number = numbers[at];
    if (read === undefined) {
      return { objects: [], functions: [], entries: [], gaps: [{ transport: number, code: 'transport_unread', message: failed }] };
    }
    const objects = [];
    const functions = [];
    const entries = [];
    for (const entry of read.objects ?? []) {
      const pgmid = String(entry.pgmid ?? 'R3TR').toUpperCase();
      const type = String(entry.type ?? '').toUpperCase();
      const name = String(entry.name ?? '').toUpperCase();
      entries.push({ pgmid, type, name, request: number, ...(entry.task ? { task: String(entry.task).toUpperCase() } : {}) });
      if (pgmid === 'R3TR' && READ_TYPES[type] !== undefined) objects.push({ type: READ_TYPES[type], name });
      else if (pgmid === 'LIMU' && CLASS_PARTS.has(type)) objects.push({ type: 'CLAS/OC', name: name.slice(0, 30).trim() });
      else if (pgmid === 'LIMU' && type === 'FUNC') functions.push(name);
    }
    return { objects, functions, entries, gaps: incompleteOf(read, number) };
  });
  const names = [...new Set(transports.flatMap((each) => each.functions))];
  const groups = new Map(
    (await resolveAll(names.map((name) => ({ how: 'function', name })))).map((answer) => [answer.wanted.name, answer]),
  );
  return transports.map(({ objects, functions, entries, gaps }, at) => {
    for (const name of functions) {
      const { target, failed } = groups.get(name);
      if (target !== undefined) objects.push({ type: target.type, name: target.name });
      else {
        gaps.push({
          transport: numbers[at],
          object_type: 'LIMU FUNC',
          object_name: name,
          code: 'function_group_unread',
          message: failed ?? 'its function group was not found',
        });
      }
    }
    return { objects, entries, gaps };
  });
}

/**
 * The development around `root` ({ type, name, package }), each part the
 * caller's where given (`given`: { packages, transports, namespace }):
 * the package hierarchy (the root's main package with its subpackages),
 * the namespace (the root's), and the objects of its transport requests
 * (the requests in the root's version history).
 */
async function developmentOf(root, given) {
  const namespace = given?.namespace !== undefined ? String(given.namespace).toUpperCase() : namespaceOf(root.name);
  let packages;
  if (Array.isArray(given?.packages)) {
    packages = await hierarchyOf(given.packages.map((name) => String(name).toUpperCase()));
  } else if (root.package !== undefined && namespace !== undefined) {
    packages = await hierarchyOf([await mainPackageOf(root.package)]);
  } else {
    // A standard root (no namespace) has no development of its own: SAP's
    // packages are not one, so none is taken and no standard object is inside.
    packages = new Set();
  }
  const transports = Array.isArray(given?.transports)
    ? [...new Set(given.transports.map((number) => String(number).toUpperCase()))]
    : await transportsOf(root);
  const requested = new Set();
  const read = await transportsObjects(transports);
  // The entries and the gaps in the requests' order, not the order their reads end in.
  for (const each of read) {
    requestEntries.push(...each.entries);
    developmentGaps.push(...each.gaps);
  }
  const lists = read.map((each) => each.objects);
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
    const read = await call('GetObjectVersions', { object_type: kind, object_name: root.name, detail: 'medium' }, 0);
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
 * keeps them; its gaps are this one's too.
 */
async function developmentFrom(uri) {
  const read = JSON.parse((await call('ReadResource', { uri }, 0)).text);
  const entry = read.development;
  if (entry === undefined || entry === null) throw new Error(`${uri}: this resource names no development`);
  for (const each of read.request_entries ?? []) requestEntries.push(each);
  developmentGaps.push(...(read.gaps ?? []));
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

const gaps = [];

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
  // What the corpus lacks may be a target, or a user, that is not here.
  developmentGaps.push(...(index.gaps ?? []));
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
  // A function module named without its group holds its place until its group is found.
  const unresolved = [];
  const wanted = [];
  for (const given of args.targets) {
    const type = TARGET_TYPES[String(given.type).toUpperCase()] ?? String(given.type).toUpperCase();
    const name = String(given.name).toUpperCase();
    if (type === 'FUGR/FF' && !name.includes('|')) {
      if (given.group !== undefined) {
        wanted.push({ object_type: type, object_name: `${String(given.group).toUpperCase()}|${name}` });
      } else {
        unresolved.push({ at: wanted.length, name });
        wanted.push(undefined);
      }
    } else {
      wanted.push({ object_type: type, object_name: name });
    }
  }
  const resolved = await resolveAll(unresolved.map(({ name }) => ({ how: 'function', name })));
  resolved.forEach((answer, at) => {
    const { name } = answer.wanted;
    if (answer.target === undefined) {
      // One module not found is its own gap: the other targets are searched.
      gaps.push({ target: `FUGR/FF ${name}`, code: 'target_not_found', message: answer.failed ?? 'no function module of that name was found' });
    } else {
      wanted[unresolved[at].at] = { object_type: 'FUGR/FF', object_name: `${answer.target.name}|${name}` };
    }
  });
  roots.push(...wanted.filter((target) => target !== undefined));
  if (roots.length === 0 && gaps.length > 0) {
    throw new Error(gaps.map((gap) => `${gap.target}: ${gap.message}`).join('; '));
  }
}
// A target given twice is one: its users are asked and counted once.
const distinct = new Map(roots.map((target) => [targetKey(target), target]));
roots.splice(0, roots.length, ...distinct.values());
if (args.index === undefined) {
  const [first] = roots;
  label =
    first === undefined
      ? 'no targets'
      : `${first.object_type.slice(0, 4)} ${first.object_name}${roots.length > 1 ? ` and ${roots.length - 1} more` : ''}`;
}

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

/** The group of a function module among the users: from its URI, else its parent where that is a function group. */
function groupOfUser(item) {
  return groupOf(item) ?? (item.parent?.object_type === 'FUGR/F' ? item.parent.object_name : undefined);
}

/** Whether a user of an answer is inside the development: a function module by its group. */
function userInside(item) {
  const group = item.object_type === 'FUGR/FF' ? groupOfUser(item) : undefined;
  return inside(development, {
    type: group === undefined ? item.object_type : 'FUGR/F',
    name: String(group ?? item.object_name).toUpperCase(),
    package: item.package,
  });
}

// ---- the walk over the users ------------------------------------------------------

/**
 * A user of an answer as a where-used target: a function module as GROUP|FM,
 * a part of a Web Dynpro component (a view, a window, a controller) as
 * COMPONENT|NAME — many components have a view of one name.
 */
function asTarget(item) {
  if (item.object_type === 'FUGR/FF') {
    const group = groupOfUser(item);
    return group === undefined ? undefined : { object_type: 'FUGR/FF', object_name: `${String(group).toUpperCase()}|${item.object_name}` };
  }
  const component = inWebDynpro(item) && inWebDynpro(item.parent) ? `${item.parent.object_name}|` : '';
  return { object_type: item.object_type, object_name: `${component}${item.object_name}` };
}

/** Whether an object of the list is of Web Dynpro. */
function inWebDynpro(item) {
  return String(item?.object_type).split('/')[0] === 'WDYN';
}

/** The id of a user of an answer, its node's and its edges'. */
function idOfUser(item) {
  const target = asTarget(item);
  return target === undefined ? `${item.object_type} ${item.object_name}` : targetKey(target);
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

/**
 * How many usages one call asks the lines of. Measured on premise
 * (2026-12-20, 283 usages of one include over 16 sessions): all in one request
 * 136 s; packs of 18: 24 s, of 9: 21 s, of 6: 17.5 s, of 4: 16 s, of 1: 19 s.
 */
const USAGES_PER_CALL = 4;

/**
 * The lines of `usages` (a list's items), asked by their identifiers, each
 * once, in packs on keys 0..parallel-1: a map identifier → { snippets }, or
 * { failed } for a usage whose own read SAP refused and for each of a pack
 * whose call failed.
 */
async function linesOf(usages) {
  const identifiers = [...new Set(usages.map((item) => item.object_identifier).filter((identifier) => identifier))];
  const packs = [];
  for (let at = 0; at < identifiers.length; at += USAGES_PER_CALL) {
    packs.push(identifiers.slice(at, at + USAGES_PER_CALL));
  }
  const lines = new Map();
  await inLanes(packs, async (pack, key) => {
    try {
      const found = await call(
        'GetWhereUsed',
        { object_identifiers: pack, detail: 'full' },
        key,
      );
      for (const item of found.queries[0].items) {
        lines.set(item.object_identifier, item.snippets_refused === undefined ? { snippets: item.snippets } : { failed: item.snippets_refused });
      }
    } catch (error) {
      for (const identifier of pack) lines.set(identifier, { failed: String(error?.message ?? error) });
    }
  });
  return lines;
}

/** Why a usage of the list lacks a line: undefined where each of its statements has one. */
function noLineOf(item, lines) {
  if (!item.object_identifier) return { code: 'line_absent', message: 'SAP gave the usage no identifier to ask its line by' };
  const found = lines.get(item.object_identifier);
  if (found?.failed !== undefined) return { code: 'lines_failed', message: found.failed };
  if (found?.snippets === undefined) return { code: 'line_absent', message: 'SAP left the usage out of its line answer, asked alone too' };
  if (found.snippets.length === 0) return { code: 'line_absent', message: 'SAP answered the usage with no line (a usage not in code has none)' };
  if (found.snippets.some((snippet) => placeOfSnippet(snippet.uri).line === null)) {
    return { code: 'line_absent', message: 'SAP gave the statement of the usage without its line' };
  }
  return undefined;
}

/**
 * The types whose objects hold no ABAP code: a use in one has no line, so
 * none is asked for and none is missing.
 */
const NOT_IN_CODE = new Set(['TABL', 'DTEL', 'DOMA', 'TTYP', 'VIEW', 'SHLP', 'ENQU']);

/** Whether a usage is in an object of code. */
function inCode(item) {
  return !NOT_IN_CODE.has(String(item.object_type).split('/')[0]);
}

/** The address of the source a usage is in: its reference without context and position. */
function sourceOf(item) {
  return String(item.reference_uri ?? '').split('#')[0].split('?')[0];
}

/**
 * The read that answers a source, by the source's address: `{ source, address,
 * tool, input, together, cds }`, `source` the same for one source however
 * its address is spelled, `together` false for a read SAP's envelope does not
 * record (the class's local includes, the type groups, and the function modules,
 * whose group is checked first), `plain` for one that answers the text alone, `cds` for a source in CDS words. Undefined where no tool
 * reads the address (a Web Dynpro controller, an enhancement, …).
 */
function readOf(address) {
  const [area = '', kind = '', name = '', part = '', inner = ''] = address
    .split('/')
    .slice(4)
    .map((segment) => {
      try {
        return decodeURIComponent(segment).toUpperCase();
      } catch {
        return segment.toUpperCase();
      }
    });
  const main = address.endsWith('/source/main') ? address : `${address}/source/main`;
  const sourceKey = (tool, input) => `${tool} ${JSON.stringify(input)}`;
  const read = (tool, input, more) => ({
    source: sourceKey(tool, input),
    address: main,
    tool,
    input,
    together: true,
    plain: false,
    cds: false,
    ...more,
  });
  switch (`${area} ${kind}`) {
    case 'OO CLASSES': {
      if (part !== 'INCLUDES' || inner === 'MAIN') {
        return read('GetClass', { class_name: name }, { address: `${address.split('/').slice(0, 7).join('/')}/source/main` });
      }
      const tool = {
        DEFINITIONS: 'GetLocalDefinitions',
        IMPLEMENTATIONS: 'GetLocalTypes',
        MACROS: 'GetLocalMacros',
        TESTCLASSES: 'GetLocalTestClass',
      }[inner];
      return tool === undefined ? undefined : read(tool, { class_name: name }, { address, together: false });
    }
    case 'OO INTERFACES':
      return read('GetInterface', { interface_name: name });
    case 'PROGRAMS PROGRAMS':
      return read('GetProgram', { program_name: name });
    case 'PROGRAMS INCLUDES':
      return read('GetInclude', { include_name: name });
    case 'FUNCTIONS GROUPS':
      if (part === 'INCLUDES') {
        // SAP serves an include of a group under the includes too: the same source.
        return read('GetFunctionInclude', { function_group_name: name, include_name: inner }, { source: sourceKey('GetInclude', { include_name: inner }) });
      }
      if (part === 'FMODULES') {
        return read('GetFunctionModule', { function_group_name: name, function_module_name: inner }, { together: false });
      }
      return read('GetFunctionGroup', { function_group_name: name });
    case 'BO BEHAVIORDEFINITIONS':
      return read('GetBehaviorDefinition', { behavior_definition_name: name }, { cds: true });
    case 'DDIC TYPEGROUPS':
      return read('GetTypeGroup', { type_group_name: name }, { together: false, plain: true });
    case 'DDIC DDL':
      return read('GetDdl', { ddl_name: part }, { cds: true });
    case 'DDIC DDLX':
      return read('GetMetadataExtension', { metadata_extension_name: part }, { cds: true });
    case 'DDIC SRVD':
      return read('GetServiceDefinition', { service_definition_name: part }, { cds: true });
    default:
      return undefined;
  }
}

/** Where the comment of an ABAP line starts: a `*` in column 1, a `"` outside a literal; its end without one. */
function commentAt(line) {
  if (line.startsWith('*')) return 0;
  // The literals open at a place: ' and `, a string template |, and the code { in one.
  const open = [];
  for (let at = 0; at < line.length; at += 1) {
    const char = line[at];
    const within = open[open.length - 1];
    if (within === "'" || within === '`') {
      if (char === within) open.pop();
    } else if (within === '|') {
      if (char === '\\') at += 1;
      else if (char === '|') open.pop();
      else if (char === '{') open.push(char);
    } else if (char === '"') {
      return at;
    } else if (char === "'" || char === '`' || char === '|') {
      open.push(char);
    } else if (char === '}' && within === '{') {
      open.pop();
    }
  }
  return line.length;
}

/** Whether `char` can be part of an ABAP name: a letter, a digit, `_`, or the `/` of a namespace. */
function ofName(char) {
  if (char === undefined) return false;
  return char === '_' || char === '/' || (char >= '0' && char <= '9') || char.toLowerCase() !== char.toUpperCase();
}

/** The code of a source's lines, upper case, comments left out: ABAP's, or CDS's (`//`, `--`, and the block form over lines). */
function codeOfLines(lines, cds) {
  if (!cds) return lines.map((line) => line.slice(0, commentAt(line)).toUpperCase());
  let block = false;
  return lines.map((line) => {
    let code = '';
    let literal = false;
    for (let at = 0; at < line.length; at += 1) {
      const two = line.slice(at, at + 2);
      if (block) {
        if (two === '*/') {
          block = false;
          code += ' ';
          at += 1;
        }
      } else if (!literal && two === '/*') {
        block = true;
        at += 1;
      } else if (!literal && (two === '//' || two === '--')) {
        break;
      } else {
        if (line[at] === "'") literal = !literal;
        code += line[at];
      }
    }
    return code.toUpperCase();
  });
}

/** Whether `code`, a line without its comment, names `name`: the whole word; a literal counts. */
function names(code, name) {
  for (let at = code.indexOf(name); at !== -1; at = code.indexOf(name, at + 1)) {
    if (!ofName(code[at - 1]) && !ofName(code[at + name.length])) return true;
  }
  return false;
}

/** The key of one source read for one target. */
const readKey = (target, source) => JSON.stringify([targetKey(target), source]);

/** The sources in the numbered answers of `recorded` (number → read), by their `source`; an answer that failed has none. */
function sourcesIn(answer, recorded) {
  const texts = new Map();
  if (answer.isError) return texts;
  for (const entry of JSON.parse(textOf(answer))) {
    const read = recorded.get(entry.number);
    if (read === undefined || entry.error !== undefined || entry.isError) continue;
    texts.set(read.source, JSON.parse(textOf(entry)).source);
  }
  return texts;
}

/** The sources of `reads` by their `source`, read together on `key`: recorded into one read envelope, which is sent once. */
async function readTogether(reads, key) {
  const { envelope_handle } = await call('CreateReadEnvelope', {}, key);
  const recorded = new Map();
  for (const read of reads) {
    const answer = await mcp.call(read.tool, { ...read.input, envelope_handle }, { session: key });
    if (!answer.isError) recorded.set(JSON.parse(textOf(answer)).number, read);
  }
  return sourcesIn(await mcp.call('ExecuteReadEnvelope', { envelope_handle }, { session: key }), recorded);
}

/** The source one read answers by itself, on `key`. */
async function readAlone(read, key) {
  const answer = await mcp.call(read.tool, read.input, { session: key });
  if (answer.isError) return undefined;
  return read.plain ? textOf(answer) : JSON.parse(textOf(answer)).source;
}

/**
 * The lines that name each target in the sources its users use it in: a map
 * readKey → sites. Each distinct source of the hop is read once, whatever
 * number of usages and targets it has, and searched here. The sources are
 * divided evenly over the keys 0..parallel-1, each key's read together in one
 * request (measured on premise, 2026-12-20, the sources of 283 users: 4 s;
 * SAP's own lines of them: 17 s); then the few no such request takes are read
 * by themselves. A source that is not read leaves no line here: SAP is asked
 * for those.
 */
async function linesByName(pairs) {
  const wanted = new Map();
  for (const { target, usages } of pairs) {
    for (const usage of usages) {
      const read = inCode(usage) ? readOf(sourceOf(usage)) : undefined;
      if (read === undefined) continue;
      if (!wanted.has(read.source)) wanted.set(read.source, { read, targets: new Map() });
      wanted.get(read.source).targets.set(targetKey(target), target);
    }
  }
  const reads = [...wanted.values()].map(({ read }) => read);
  const together = reads.filter((read) => read.together);
  const alone = reads.filter((read) => !read.together);
  const texts = new Map();
  if (together.length > 0) {
    await inLanes(balancedGroups(together, Math.min(parallel, together.length)), async (group, key) => {
      try {
        for (const [source, text] of await readTogether(group, key)) texts.set(source, text);
      } catch {
        // Not read: SAP is asked for the lines.
      }
    });
  }
  await inLanes(alone, async (read, key) => {
    try {
      texts.set(read.source, await readAlone(read, key));
    } catch {
      // Not read: SAP is asked for the lines.
    }
  });
  const sites = new Map();
  for (const [source, { read, targets }] of wanted) {
    const text = texts.get(source);
    if (typeof text !== 'string') continue;
    const lines = text.split('\n');
    const code = codeOfLines(lines, read.cds);
    for (const target of targets.values()) {
      const name = target.object_name.slice(target.object_name.indexOf('|') + 1).toUpperCase();
      const found = [];
      lines.forEach((line, at) => {
        if (!names(code[at], name)) return;
        found.push({ include: read.address, line: at + 1, statement: line.trim(), element: null, found_by: 'name' });
      });
      if (found.length > 0) sites.set(readKey(target, source), found);
    }
  }
  return sites;
}

/** The method or other element a snippet's URI names (`…#type=…;name=<element>;…`): its lines may count from there. */
function elementOf(uri) {
  const named = String(uri).split('#')[1]?.split(';').find((part) => part.startsWith('name='));
  if (named === undefined) return null;
  const name = named.slice('name='.length);
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/**
 * The call sites of every pair of a target and its user, in the pairs' order:
 * `{ sites, absent }`. A site is a line that names the target in the source
 * the usage is in (`found_by: 'name'`); for a usage whose source names it
 * nowhere, or was not read, SAP's own lines (`found_by: 'sap'`). `absent`:
 * why a usage in code has neither.
 */
async function sitesOf(pairs) {
  const byName = await linesByName(pairs);
  const namedIn = (target, usage) => byName.get(readKey(target, readOf(sourceOf(usage))?.source ?? ''));
  const unnamed = (target) => (usage) => inCode(usage) && namedIn(target, usage) === undefined;
  const lines = await linesOf(pairs.flatMap(({ target, usages }) => usages.filter(unnamed(target))));
  return pairs.map(({ target, usages }) => {
    // Two usages on one line are one site. SAP's line is told apart by its
    // position without the column: in a class it names the method too, whose
    // own lines SAP may count.
    const sites = new Map();
    const absent = new Map();
    const asked = unnamed(target);
    for (const usage of usages) {
      if (!asked(usage)) {
        for (const site of namedIn(target, usage) ?? []) {
          sites.set(JSON.stringify([site.include, site.line]), site);
        }
        continue;
      }
      const missing = noLineOf(usage, lines);
      if (missing !== undefined) {
        const key = `${missing.code} ${missing.message}`;
        if (!absent.has(key)) absent.set(key, { ...missing, usages: [] });
        absent.get(key).usages.push(usage.reference_uri ?? null);
      }
      for (const snippet of lines.get(usage.object_identifier)?.snippets ?? []) {
        const place = placeOfSnippet(snippet.uri);
        const statement = snippet.content.trim();
        const key = JSON.stringify([snippet.uri.split('start=')[0], place.line, statement]);
        if (!sites.has(key)) sites.set(key, { ...place, statement, element: elementOf(snippet.uri), found_by: 'sap' });
      }
    }
    return { sites: [...sites.values()], absent: [...absent.values()] };
  });
}

const nodes = new Map();
const edges = [];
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

let level = roots;
for (let depth = 1; level.length > 0 && (depthLimit === undefined || depth <= depthLimit); depth += 1) {
  // The users of every target of the hop. One where-used call for many
  // objects is one ADT batch, and SAP answers its parts one after another;
  // so the targets go in balanced groups, one call per group, the groups side
  // by side on the keys 0..parallel-1 — as many groups as keys, no more than
  // targets. A group's call that fails is a gap for each of its targets. A
  // function module goes alone: the tool refuses a whole call for one module
  // that is missing or in another group.
  const modules = level.filter((target) => target.object_type === 'FUGR/FF');
  const others = level.filter((target) => target.object_type !== 'FUGR/FF');
  const groups = [
    ...(others.length === 0 ? [] : balancedGroups(others, Math.min(parallel, others.length))),
    ...modules.map((target) => [target]),
  ];
  const answered = await inLanes(groups, async (group, key) => {
    try {
      const found = await call(
        'GetWhereUsed',
        { objects: group.map((target) => ({ object_type: target.object_type, object_name: target.object_name })), detail: 'full' },
        key,
      );
      return { queries: found.queries };
    } catch (error) {
      return { failed: String(error?.message ?? error) };
    }
  });
  const queryOf = new Map();
  groups.forEach((group, at) => {
    const found = answered[at];
    if (found.failed !== undefined) {
      for (const target of group) gaps.push({ target: targetKey(target), code: 'where_used_failed', message: found.failed });
      return;
    }
    found.queries.forEach((query, inGroup) => queryOf.set(group[inGroup], query));
  });
  // In the targets' order, whatever call read each.
  const queried = level.filter((target) => queryOf.has(target)).map((target) => ({ target, query: queryOf.get(target) }));
  const pairs = [];
  for (const { target, query } of queried) {
    for (const error of query.errors ?? []) {
      gaps.push({ target: targetKey(target), code: error.code, message: error.message });
    }
    const { references_sap: counted, references_returned: returned } = query.totals;
    if (counted > returned) {
      gaps.push({ target: targetKey(target), code: 'usages_missing', message: `SAP counts ${counted} usages, its list holds ${returned}` });
    }
    // Every usage under the user the list names it by: one pair per user.
    const users = new Map();
    for (const item of query.items) {
      if (item.role !== 'result') continue;
      if (!item.object_type || !item.object_name) {
        gaps.push({ target: targetKey(target), code: 'user_unresolved', message: `SAP names no object for the usage at ${item.reference_uri ?? 'no address'}` });
        continue;
      }
      const key = idOfUser(item);
      if (users.has(key)) users.get(key).push(item);
      else users.set(key, [item]);
    }
    for (const usages of users.values()) pairs.push({ target, user: usages[0], usages });
  }
  // Where each user uses each target: no list is read again.
  const found = await sitesOf(pairs);
  const next = new Map();
  const usersAt = new Set();
  pairs.forEach(({ target, user }, at) => {
    const userTarget = asTarget(user);
    const userId = idOfUser(user);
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
    // An edge per site; a user with none has one edge without a place.
    const { sites, absent } = found[at];
    const edge = { target: targetKey(target), user: userId, package: user.package ?? null };
    for (const gap of absent) gaps.push({ target: edge.target, user: userId, ...gap });
    for (const site of sites.length > 0 ? sites : [{ include: null, line: null, statement: null, element: null, found_by: null }]) {
      edges.push({ ...edge, ...site });
    }
    // A user outside the development is shown with its call site; its own users are not searched.
    if (within && userTarget !== undefined && FOLLOWED.has(userTarget.object_type) && !visited.has(userId)) {
      visited.add(userId);
      next.set(userId, userTarget);
    }
  });
  byDepth.push({ depth, targets: level.length, users: usersAt.size });
  level = [...next.values()];
}

/** `gaps`, each once: a gap carried on from a resource may be found again here. */
const distinctGaps = (gaps) => [...new Map(gaps.map((gap) => [JSON.stringify(gap), gap])).values()];

/** How the lines were found, in the graph and in the answer. */
const LINES_NOTE =
  "the users are SAP's; a line with found_by 'name' names the target in the user's source (a literal too), so an indirect use through a variable is not listed; a line with found_by 'sap' is SAP's own, where the source does not name the target";

const graph = {
  targets: label,
  development: developmentEntry(development),
  nodes: [...nodes.values()],
  lines: LINES_NOTE,
  edges,
  gaps: distinctGaps([...gaps, ...developmentGaps]),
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
      holds: `the reverse dependency graph: ${roots.length} targets, ${nodes.size - roots.length} users, ${edges.length} uses, each { target, user, package, include, line, statement, element, found_by }; ${LINES_NOTE}`,
    },
  ],
  next: [
    {
      read: saved.uri,
      for: 'the uses of each target, with the line and the statement where they are known; its gaps name the others — the where-used lists are not read again',
    },
  ],
};

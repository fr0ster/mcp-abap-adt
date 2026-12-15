/**
 * @script development
 * @description Computes a development (packages, namespace, transports,
 * members) from a root or packages; stores it in a session resource, returns
 * its URI.
 * @input {
 *   "type": "object",
 *   "description": "Computes a development and writes it as a resource: its packages, namespace and transport requests, and its members — its own objects, its enhancement implementations, and the standard sources it modifies, each modification a block the Modification Assistant marked with one of its requests. A mark whose request is not in the system (a trace of a patch) is dropped; one of a request in the system that is not the development's is listed at the boundary as a foreign modification.",
 *   "properties": {
 *     "root": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}}, "required": ["type", "name"], "description": "With root: the object the development is around, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module); give this or packages."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "With packages (or beside root): the development's packages, each with its subpackages (default the root's main package; none for a standard root: SAP's packages are no development)."},
 *     "transports": {"type": "array", "items": {"type": "string"}, "description": "The development's transport requests (default those in the root's version history, where the set reads one)."},
 *     "namespace": {"type": "string", "description": "The development's namespace (default the root's: /NS/, Z or Y; none for standard)."},
 *     "name": {"type": "string", "description": "The development's name, which starts its resource's description (default the root, else the first package)."}
 *   },
 *   "anyOf": [{"required": ["root"]}, {"required": ["packages"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The URI of the development resource and its counts — members by kind (own, enhancement, modification), foreign modifications at the boundary, the marks found, counted and dropped by rule (not in the system, another development's), and the requests whose standard objects carry no counted modification (a patch: one entry per request, not a gap per object). The resource is JSON { name, development, members, boundary, markers, dropped_requests, requests_checked, request_entries, gaps }; give its URI to corpus, impact or a graph as development. Beside the counts, resources lists each resource it wrote with a line saying what it holds, and next the steps that read on — a resource to read, or a script to run with its arguments ready.",
 *   "properties": {
 *     "development_uri": {"type": "string"},
 *     "members": {"type": "object"},
 *     "boundary": {"type": "integer"},
 *     "markers": {"type": "object"},
 *     "dropped_requests": {"type": "integer"},
 *     "gaps": {"type": "integer"},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"}
 *   },
 *   "required": ["development_uri", "members", "boundary", "markers", "dropped_requests", "gaps", "stored_in", "resources", "next"]
 * }
 * @calls GetPackageContents
 * @calls GetPackage
 * @calls ReadTransportObjects
 * @calls DescribeByList
 * @calls GetObjectVersions
 * @calls GetProgram
 * @calls GetInclude
 * @calls WriteResource
 * @calls [GetSqlQuery]
 * @set core
 * @group analytics
 */

/** The analytics library, whose scripts an answer names as next steps. */
const LIBRARY = 'mcp-abap://library/analytics/';

/** The session keys the script uses: 0 .. mcp.parallelCalls - 1, the run's bound. */
const parallel = mcp.parallelCalls;
if (args.root === undefined && args.packages === undefined) {
  throw new Error('give root or packages');
}
if (args.packages !== undefined && (!Array.isArray(args.packages) || args.packages.length === 0)) {
  throw new Error('packages must be a list of at least one package');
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
 * A source read's text: the structured part's, the JSON text's `source`, or
 * the answer's text itself — a terse source read answers the code alone.
 */
async function callSource(tool, input, key) {
  const answer = await mcp.call(tool, input, { session: key });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured?.kind === 'answer') {
    return String(structured.data?.source_part?.text ?? structured.data?.source ?? '');
  }
  const text = textOf(answer);
  if (!text.startsWith('{')) return text;
  const parsed = JSON.parse(text);
  return typeof parsed.source === 'string' ? parsed.source : text;
}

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

// ---- the requests a mark names: in the system, and the development's ---------

/** What the marks of the development's sources counted: found, counted, and dropped by rule. */
const markers = { found: 0, counted: 0, dropped_not_in_system: 0, dropped_foreign: 0, checked_by: null };

/** Whether `text` holds only upper-case letters, digits and `extra`'s characters, and is not empty. */
function plainName(text, extra) {
  if (text === '' || text.length > 40) return false;
  for (const character of text) {
    const letter = character >= 'A' && character <= 'Z';
    const digit = character >= '0' && character <= '9';
    if (!letter && !digit && !extra.includes(character)) return false;
  }
  return true;
}

/**
 * The rows of an SQL read (the set's), or undefined where the set serves
 * none or it answers an error: the caller then does without it. On session
 * key `key`, 0 by default.
 */
async function sqlRows(sql, rows, key = 0) {
  const answer = await mcp.call(
    'GetSqlQuery',
    { sql_query: sql, row_number: rows, detail: 'medium' },
    { session: key },
  );
  if (answer.isError) return undefined;
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    return structured.kind === 'answer' ? (structured.data?.rows ?? []) : undefined;
  }
  return JSON.parse(textOf(answer)).rows ?? [];
}

/**
 * The requests among `numbers` the system holds, each with its parent
 * request ('' for a request itself): one SQL read of E070 per hundred,
 * undefined where the set reads no SQL.
 */
async function requestsBySql(numbers) {
  const chunks = [];
  for (let at = 0; at < numbers.length; at += 100) chunks.push(numbers.slice(at, at + 100));
  // The chunks need nothing of each other: over the session keys, their rows
  // taken in the chunks' order.
  const read = await inLanes(chunks, (chunk, key) =>
    sqlRows(
      `SELECT trkorr, strkorr FROM e070 WHERE trkorr IN ( ${chunk.map((number) => `'${number}'`).join(', ')} )`,
      chunk.length,
      key,
    ),
  );
  if (read.some((rows) => rows === undefined)) return undefined;
  const found = new Map();
  for (const rows of read) {
    for (const row of rows) {
      found.set(String(row.TRKORR ?? '').toUpperCase(), String(row.STRKORR ?? '').toUpperCase());
    }
  }
  return found;
}

/** The same without SQL: one read of each request over the session keys; a read that fails is a request not in the system. */
async function requestsOneByOne(numbers) {
  const read = await inLanes(numbers, async (number, key) => {
    try {
      await call(
    'ReadTransportObjects',
    { transport_number: number, detail: 'medium' },
        key,
      );
      return true;
    } catch {
      return false;
    }
  });
  const found = new Map();
  numbers.forEach((number, at) => {
    if (read[at]) found.set(number, '');
  });
  return found;
}

/**
 * Checks the requests `numbers` the marks name, each once, into
 * `development.verdicts`: `own` (in the system, and one of the
 * development's requests or a task of one), `foreign` (in the system,
 * another's) or `missing` (not in the system: a trace of a patch).
 */
async function checkRequests(development, numbers) {
  const wanted = [...new Set(numbers)].filter((number) => !development.verdicts.has(number));
  const shaped = wanted.filter((number) => plainName(number, ''));
  for (const number of wanted) {
    if (!shaped.includes(number)) development.verdicts.set(number, 'missing');
  }
  if (shaped.length === 0) return;
  const owned = new Set(development.transports);
  const asked = [...new Set([...shaped, ...development.transports.filter((number) => plainName(number, ''))])];
  let found = await requestsBySql(asked);
  if (found === undefined) {
    markers.checked_by = 'reads';
    found = await requestsOneByOne(shaped);
  } else {
    markers.checked_by = 'sql';
    for (const number of development.transports) {
      const parent = found.get(number);
      if (parent !== undefined && parent !== '') owned.add(parent);
    }
  }
  for (const number of shaped) {
    const parent = found.get(number);
    development.verdicts.set(
      number,
      parent === undefined ? 'missing' : owned.has(number) || (parent !== '' && owned.has(parent)) ? 'own' : 'foreign',
    );
  }
}

// ---- the enhancement implementations: what the SQL read says of them ------------

/**
 * What the SQL read says of the enhancement implementations `names`: a map
 * name → { tool, objects, badis } — its tool (ENHHEADER), the objects it
 * names with their usage (ENHOBJ), and the BAdIs it implements with their
 * classes (BADI_IMPL); undefined where the set reads no SQL.
 */
async function enhancementFacts(names) {
  const facts = new Map();
  const named = names.filter((name) => plainName(name, '_/'));
  if (named.length === 0) return facts;
  const list = named.map((name) => `'${name}'`).join(', ');
  // The three reads need nothing of each other: at once, on keys 0, 1 and 2.
  const reads = await Promise.all(
    [
      sqlRows(`SELECT enhname, enhtooltype FROM enhheader WHERE version = 'A' AND enhname IN ( ${list} )`, named.length, 0),
      sqlRows(
        `SELECT enhname, obj_type, obj_name, elemusage FROM enhobj WHERE version = 'A' AND enhname IN ( ${list} )`,
        named.length * 50,
        Math.min(1, lastKey),
      ),
      sqlRows(
        `SELECT enhname, badi_name, class_name FROM badi_impl WHERE enhname IN ( ${list} )`,
        named.length * 50,
        Math.min(2, lastKey),
      ),
    ].map((read) =>
      read.then(
        (value) => ({ value }),
        (error) => ({ error }),
      ),
    ),
  );
  /** A read's rows, or what it threw, judged in the order one read after the other would. */
  const rowsOf = (read) => {
    if ('error' in read) throw read.error;
    return read.value;
  };
  const headers = rowsOf(reads[0]);
  if (headers === undefined) return undefined;
  const objects = rowsOf(reads[1]);
  const badis = rowsOf(reads[2]);
  if (objects === undefined || badis === undefined) return undefined;
  for (const name of named) facts.set(name, { tool: null, objects: [], badis: [] });
  const of = (row) => facts.get(String(row.ENHNAME ?? '').toUpperCase());
  for (const row of headers) {
    const each = of(row);
    if (each !== undefined) each.tool = String(row.ENHTOOLTYPE ?? '');
  }
  for (const row of objects) {
    of(row)?.objects.push({
      object_type: String(row.OBJ_TYPE ?? ''),
      object_name: String(row.OBJ_NAME ?? ''),
      usage: String(row.ELEMUSAGE ?? ''),
    });
  }
  for (const row of badis) {
    of(row)?.badis.push({ badi: String(row.BADI_NAME ?? ''), class: String(row.CLASS_NAME ?? '').toUpperCase() });
  }
  return facts;
}

/**
 * What an enhancement changes, by its facts: the object it hooks or
 * redefines (a class, an interface, a program or a function group the
 * corpus reads), else the enhancement spot it implements; null when
 * neither is named.
 */
function changedBy(facts) {
  const hooked = facts.objects.find(
    (object) => (object.usage === 'REDO' || object.usage === 'RDEF') && READ_TYPES[object.object_type] !== undefined,
  );
  if (hooked !== undefined) return `${READ_TYPES[hooked.object_type]} ${hooked.object_name}`;
  const spot = facts.objects.find((object) => object.usage === 'EXTO');
  return spot === undefined ? null : `${spot.object_type} ${spot.object_name}`;
}

// ---- what the development changes in standard objects --------------------------

/**
 * The blocks the Modification Assistant marks in a source: each opened by
 * `*{   <KIND> <REQUEST> <n>` and closed by `*}   <KIND>`, read by plain
 * code: { kind, request, number, first_line, last_line, text }.
 */
function markedBlocks(text) {
  const blocks = [];
  let open;
  text.split('\n').forEach((line, at) => {
    if (open === undefined) {
      if (!line.startsWith('*{')) return;
      const words = line
        .slice(2)
        .split(' ')
        .flatMap((word) => word.split('\t'))
        .filter((word) => word !== '');
      open = {
        kind: String(words[0] ?? '').toUpperCase(),
        request: String(words[1] ?? '').toUpperCase(),
        number: words[2] ?? null,
        first_line: at + 1,
        lines: [line],
      };
      return;
    }
    open.lines.push(line);
    if (line.startsWith('*}')) {
      blocks.push({
        kind: open.kind,
        request: open.request,
        number: open.number,
        first_line: open.first_line,
        last_line: at + 1,
        text: open.lines.join('\n'),
      });
      open = undefined;
    }
  });
  return blocks;
}

/**
 * The requests whose standard objects carry no counted modification: one
 * entry each — the request, how many of its objects were dropped and why,
 * and whether all of them were. A patch (a note's corrections, say) is not
 * the development: its objects are neither members nor gaps.
 */
const droppedRequests = [];

/**
 * The standard sources the development's requests carry (outside its
 * namespace: an include or a program), each read once and its marked
 * blocks checked: { object, own, foreign }, `own` the blocks of a request
 * in the system that is the development's, `foreign` those of a request in
 * the system that is another's; a block of a request not in the system (a
 * trace of a patch) is dropped. A standard object of a request with no
 * counted block is dropped too, counted in `droppedRequests` by why:
 * `no_marks` (a source with no marked block), `patch_marks` (only marks of
 * requests not in the system), `foreign_marks` (only another
 * development's; it is also listed outside as a foreign modification),
 * `marks_not_read` (any entry but an include or a program: its marks are
 * not read), `read_failed`.
 */
async function modifiedSources() {
  /** Per request: its standard entries, each by `TYPE NAME`. */
  const byRequest = new Map();
  const seen = new Set();
  const wanted = [];
  for (const entry of requestEntries) {
    if (development.namespace !== undefined && entry.name.startsWith(development.namespace)) continue;
    const type = entry.type === 'REPS' ? 'PROG/I' : entry.type === 'PROG' && entry.pgmid === 'R3TR' ? 'PROG/P' : undefined;
    const key = `${type ?? `${entry.pgmid} ${entry.type}`} ${entry.name}`;
    if (!byRequest.has(entry.request)) byRequest.set(entry.request, new Set());
    byRequest.get(entry.request).add(key);
    if (type === undefined || seen.has(key)) continue;
    seen.add(key);
    wanted.push({ type, name: entry.name, key });
  }
  /** Why each standard entry was dropped, by its key; an entry absent from it counted. */
  const why = new Map();
  for (const keys of byRequest.values()) {
    for (const key of keys) {
      if (key.startsWith('PROG/')) continue;
      why.set(key, 'marks_not_read');
    }
  }
  const read = await inLanes(wanted, async (object, key) => {
    try {
      const text = await callSource(
        object.type === 'PROG/I' ? 'GetInclude' : 'GetProgram',
        object.type === 'PROG/I' ? { include_name: object.name } : { program_name: object.name },
        key,
      );
      return { object, text, blocks: markedBlocks(text) };
    } catch {
      why.set(object.key, 'read_failed');
      return undefined;
    }
  });
  const sources = read.filter((each) => each !== undefined);
  await checkRequests(
    development,
    sources.flatMap((each) => each.blocks.map((block) => block.request)),
  );
  const found = [];
  for (const { object, text, blocks } of sources) {
    markers.found += blocks.length;
    const own = blocks.filter((block) => development.verdicts.get(block.request) === 'own');
    const foreign = blocks.filter((block) => development.verdicts.get(block.request) === 'foreign');
    markers.counted += own.length;
    markers.dropped_foreign += foreign.length;
    markers.dropped_not_in_system += blocks.length - own.length - foreign.length;
    if (own.length === 0) {
      why.set(object.key, blocks.length === 0 ? 'no_marks' : foreign.length === 0 ? 'patch_marks' : 'foreign_marks');
    }
    if (own.length === 0 && foreign.length === 0) continue;
    found.push({ object: { type: object.type, name: object.name }, text, own, foreign });
  }
  for (const [request, keys] of byRequest) {
    const reasons = {};
    let dropped = 0;
    for (const key of keys) {
      const reason = why.get(key);
      if (reason === undefined) continue;
      dropped += 1;
      reasons[reason] = (reasons[reason] ?? 0) + 1;
    }
    if (dropped > 0) droppedRequests.push({ request, objects: keys.size, dropped, all_dropped: dropped === keys.size, reasons });
  }
  return found;
}

/** A block as a development lists it: its kind, lines and request, no code. */
const blockFacts = (block) => ({ kind: block.kind, first_line: block.first_line, last_line: block.last_line, request: block.request });

/** What modifications and enhancements could not be read. */
const modificationGaps = [];


// ---- the development --------------------------------------------------------

let root;
if (args.root !== undefined) {
  const type = String(args.root.type).toUpperCase();
  const name = String(args.root.name).toUpperCase();
  if (type === 'FUNC' || type === 'FUGR/FF') {
    const [found] = await resolveAll([{ how: 'function', name }]);
    if (found?.failed !== undefined) throw new Error(`${name}: ${found.failed}`);
    root = found?.target;
    if (root === undefined) throw new Error(`${name}: no function module of that name was found`);
  } else {
    root = { type: READ_TYPES[type] ?? type, name };
  }
  if (root.package === undefined) {
    const known = (await packagesOf([root])).get(`${root.type} ${root.name}`);
    if (known !== undefined) root = { ...root, package: known };
  }
}
const development = await developmentOf(root ?? { type: '', name: '' }, {
  packages: args.packages,
  transports: args.transports,
  namespace: args.namespace,
});
const label =
  args.name ??
  (root !== undefined ? `${root.type.slice(0, 4)} ${root.name}` : `DEVC ${String(args.packages[0]).toUpperCase()}`);

// ---- its members ---------------------------------------------------------------

/** The members by `MAIN NAME`: { object_type, object_name, package, kind, requests }. */
const members = new Map();
function addMember(type, name, pkg, request) {
  const key = `${type.slice(0, 4)} ${name}`;
  let member = members.get(key);
  if (member === undefined) {
    member = {
      object_type: type,
      object_name: name,
      package: pkg ?? null,
      kind: type.startsWith('ENHO') ? 'enhancement' : 'own',
      requests: [],
    };
    members.set(key, member);
  }
  if (member.package === null && pkg) member.package = pkg;
  if (request !== undefined && !member.requests.includes(request)) member.requests.push(request);
  return member;
}

// The members (the package contents, the requests' entries) with their
// enhancements' facts, and the modifications read by their marks, need
// nothing of each other: the two run side by side, the contents on the last
// key. The modifications become members after the others, as one after the
// other would add them.
async function membersAndEnhancements() {
  // The package hierarchy's objects, in one read of its packages' contents.
  if (development.packages.size > 0) {
    const contents = await call(
      'GetPackageContents',
      { package_names: [...development.packages], detail: 'medium' },
      lastKey,
    );
    for (const listing of contents.packages ?? []) {
      for (const item of listing.items ?? []) {
        if (item.is_package) continue;
        addMember(
          String(item.object_type ?? ''),
          String(item.object_name ?? '').toUpperCase(),
          typeof item.package === 'string' ? item.package : listing.package_name,
        );
      }
    }
  }

  // The requests' entries: an object of the hierarchy gets its requests; one
  // outside it is a member when it is in the namespace. A part of a class is
  // its class; another entry keeps its own type.
  for (const entry of requestEntries) {
    const type =
      entry.pgmid === 'LIMU' && CLASS_PARTS.has(entry.type)
        ? 'CLAS/OC'
        : entry.pgmid === 'R3TR'
          ? (READ_TYPES[entry.type] ?? entry.type)
          : `${entry.pgmid} ${entry.type}`;
    const name = entry.pgmid === 'LIMU' && CLASS_PARTS.has(entry.type) ? entry.name.slice(0, 30).trim() : entry.name;
    const inNamespace = development.namespace !== undefined && name.startsWith(development.namespace);
    if (members.has(`${type.slice(0, 4)} ${name}`) || inNamespace) addMember(type, name, undefined, entry.request);
  }

  // ---- the enhancements: which tool, what they enhance -----------------------------

  const enhancements = [...members.values()].filter((member) => member.kind === 'enhancement');
  if (enhancements.length > 0) {
    const facts = await enhancementFacts(enhancements.map((member) => member.object_name));
    if (facts === undefined) {
      modificationGaps.push({
        code: 'enhancement_kinds_unread',
        message: 'no SQL read: which enhancement implementations are class enhancements, and what each enhances, is not known',
      });
    } else {
      for (const member of enhancements) {
        const each = facts.get(member.object_name);
        if (each === undefined) continue;
        member.tool = each.tool;
        member.objects = each.objects;
        member.badis = each.badis;
        member.changes = changedBy(each);
        if (each.tool !== 'CLASENH') continue;
        modificationGaps.push({
          object_type: 'ENHO',
          object_name: member.object_name,
          code: 'enhancement_unread',
          message: 'a class enhancement: no tool reads its code',
        });
      }
    }
  }
}

const [, modified] = await together([membersAndEnhancements(), modifiedSources()]);

// ---- the modifications, by their marks -------------------------------------------

const boundary = [];
for (const { object, own, foreign } of modified) {
  if (own.length > 0) {
    const member = addMember(object.type, object.name, undefined, undefined);
    member.kind = 'modification';
    member.requests = [...new Set(own.map((block) => block.request))];
    member.blocks = own.map(blockFacts);
  }
  if (foreign.length > 0) {
    boundary.push({
      object_type: object.type,
      object_name: object.name,
      kind: 'foreign-modification',
      requests: [...new Set(foreign.map((block) => block.request))],
      blocks: foreign.map(blockFacts),
    });
  }
}

// ---- the resource ----------------------------------------------------------------

const listed = [...members.values()].sort((a, b) =>
  a.kind === b.kind ? `${a.object_type} ${a.object_name}`.localeCompare(`${b.object_type} ${b.object_name}`) : a.kind.localeCompare(b.kind),
);
const gaps = [...developmentGaps, ...modificationGaps];
const byKind = { own: 0, enhancement: 0, modification: 0 };
for (const member of listed) byKind[member.kind] += 1;
const saved = await call(
  'WriteResource',
  {
    kind: 'transfer',
    text: JSON.stringify({
      name: label,
      development: developmentEntry(development),
      members: listed,
      boundary,
      markers,
      dropped_requests: droppedRequests,
      requests_checked: Object.fromEntries(development.verdicts),
      request_entries: requestEntries,
      gaps,
    }),
    description: `${label} / development`,
    mime_type: 'application/json',
  },
  0,
);

// The answer names what is stored and how to read it (README, "What a script answers").
return {
  development_uri: saved.uri,
  members: byKind,
  boundary: boundary.length,
  markers,
  dropped_requests: droppedRequests.length,
  gaps: gaps.length,
  stored_in: `Stored in 1 resources of this session; read ${saved.uri} first.`,
  resources: [
    {
      uri: saved.uri,
      holds: `the development: its packages, requests and namespace, its members by kind (${Object.entries(byKind).map(([kind, count]) => `${count} ${kind}`).join(', ')}), ${boundary.length} at its boundary, ${gaps.length} gaps`,
    },
  ],
  next: [
    {
      run: `${LIBRARY}corpus.js`,
      args: { development: saved.uri },
      for: 'the code of its members, read once into resources',
    },
    {
      run: `${LIBRARY}impact.js`,
      args: { development: saved.uri, targets: [{ type: '<type>', name: '<name>' }] },
      for: 'what inside and at the edge of the development uses a target',
    },
    { read: saved.uri, for: 'its members, each with its kind and package' },
  ],
};

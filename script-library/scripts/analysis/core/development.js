/**
 * @script development
 * @description Computes a development (packages, namespace, transports,
 * members) from a root or packages; stores it in a session resource, returns
 * its URI.
 * @input {
 *   "type": "object",
 *   "description": "Computes a development and writes it as a resource: its packages, namespace and transport requests, and its members — its own objects, its enhancement implementations, and the standard sources it modifies, each modification a block the Modification Assistant marked with one of its requests. A mark whose request is not in the system (a trace of a patch) is dropped; one of a request in the system that is not the development's is listed at the boundary as a foreign modification. Members, each with its kind and the requests that list it: own — an object of the package hierarchy (one read of the packages' contents), or one of the requests in the namespace (an object the development's request merely locks stays out); enhancement — an enhancement implementation among them, with its tool by its ADT type (HOOK_IMPL for ENHO/XHH, a source code plugin; BADI_IMPL for ENHO/XHB, a BAdI implementation; else null), carrying from its metadata the objects it names with SAP's usage code, its BAdIs with their implementing classes and what it changes (changes: the object it hooks, else its enhancement spot); a class enhancement, or a kind ADT reads by other means, is the gap enhancement_unread, and one whose metadata SAP refused the gap enhancement_objects_unread; modification — a standard include or program of its requests, with each block the Modification Assistant marked (*{ INSERT|REPLACE|DELETE <request> <n> … *}, read by plain code): its kind, lines and request. A function module a request lists is its function group, a member with that request. A mark counts only where its request is in the system and is the development's (one of its requests, or a task of one); a mark of a request SAP refused to answer is dropped as unread, and the request is a gap, as it may well be in the system. Each request a mark names is read once, and a task is known by the request it is on; where one is of another development, the development's requests are read once too, as one given may itself be a task. A patch stays outside the development: a standard object of its requests (outside the namespace) with zero counted modifications — a note's correction, say — is dropped, as a member and as a gap; each request with such objects is one entry of dropped_requests.",
 *   "properties": {
 *     "root": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}}, "required": ["type", "name"], "description": "With root: the object the development is around, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module); give this or packages."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "With packages (or beside root): the development's packages, each with its subpackages (default the root's main package: the top package above the root's package, below its structure package; a standard root, outside every namespace, has an empty default, as SAP's packages are a development of SAP's own, and its development then has zero members)."},
 *     "transports": {"type": "array", "items": {"type": "string"}, "description": "The development's transport requests (default those in the root's version history)."},
 *     "namespace": {"type": "string", "description": "The development's namespace (default the root's: /NS/, Z or Y; standard SAP has an empty one)."},
 *     "name": {"type": "string", "description": "The development's name, which starts its resource's description (default the root, else the first package)."}
 *   },
 *   "anyOf": [{"required": ["root"]}, {"required": ["packages"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { members, boundary }: each object with its kind and package, a modification with its blocks. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. The URI of the development resource and its counts — members by kind (own, enhancement, modification), foreign modifications at the boundary, the marks found, counted and dropped by rule (not in the system, another development's), and the requests whose standard objects carry no counted modification (a patch: one entry per request, not a gap per object). The resource is JSON { name, development, members, boundary, markers, dropped_requests, requests_checked, request_entries, modified_sources, source_outcomes, gaps }; give its URI to corpus, where-used or a graph as development. It is the development as it was when this ran: after a change in the system, run development again. Beside the counts, resources lists each resource it wrote with a line saying what it holds, and next the steps that read on — a resource to read, or a script to run with its arguments ready. Each entry of dropped_requests names the request, how many of its standard objects there are and were dropped, whether all were, and why: no_marks, patch_marks, foreign_marks, unread_marks, marks_not_read (an entry other than an include or a program), read_failed (its source was refused, a gap that names it; corpus reads it again). modified_sources holds each modified source with the code of its blocks, source_outcomes what each source read came to; markers counts the marks found, counted, and dropped by each rule. corpus and where-used carry its gaps on as their own. gaps names what is unread, by its code: package_unread, contents_unread (a package SAP refused to list), not_loaded (a node of a package SAP listed and left unloaded), transport_unread, incomplete_object (an entry of a request that lacks its name or type), function_group_unread (a function module of a request whose group stayed unfound), versions_unread, package_lookup_failed (the root's package lookup failed), read_failed (a modified source), enhancement_unread, enhancement_objects_unread and modifications_unknown: a development given by packages or a namespace with zero known transport requests — modifications are found through the entries of its requests alone, so give transports.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "development_uri": {"type": "string"},
 *         "members": {"type": "object"},
 *         "boundary": {"type": "integer"},
 *         "markers": {"type": "object"},
 *         "dropped_requests": {"type": "integer"},
 *         "gaps": {"type": "integer"},
 *         "routes": {"type": "array", "items": {"enum": ["adt"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["development_uri", "members", "boundary", "markers", "dropped_requests", "gaps", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"members": {"type": "array"}, "boundary": {"type": "array"}}, "required": ["members", "boundary"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Computes a development from a root or packages: its packages, namespace, transports and members, modifications included.
 * @calls GetPackageContents
 * @calls GetPackage
 * @calls ReadTransportObjects
 * @calls GetTransport
 * @calls DescribeByList
 * @calls GetObjectVersions
 * @calls GetProgram
 * @calls GetInclude
 * @calls GetEnhancementImpl
 * @calls WriteResource
 * @calls [CreateReadEnvelope]
 * @calls [ExecuteReadEnvelope]
 * @stores development
 * @route adt
 * @set core
 * @group analysis
 */

/** The analysis library, whose scripts an answer names as next steps. */
const LIBRARY = 'mcp-abap://library/analysis/';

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

/**
 * `answers` with the numbered answers of `sent` in the `places` (number →
 * index) of the reads recorded: each with its structured part, which `sent`
 * carries beside the texts — of a single answer as its own. A read with no
 * answer has an error; one refused with the whole request it was in
 * (`envelope_refused`), not by itself, stays undefined.
 */
function placed(answers, places, sent) {
  const refusal = (error) => ({ isError: true, content: [{ type: 'text', text: typeof error === 'string' ? error : JSON.stringify(error) }] });
  const entries = JSON.parse(textOf(sent));
  const beside = sent.structuredContent;
  const structured = new Map(
    entries.length === 1
      ? [[entries[0].number, beside]]
      : (beside?.answers ?? []).map((each) => [each.number, each.structuredContent]),
  );
  for (const at of places.values()) answers[at] = refusal('no answer');
  for (const { number, error, envelope_refused, ...answer } of entries) {
    if (envelope_refused === true) answers[places.get(number)] = undefined;
    else answers[places.get(number)] = error === undefined ? { ...answer, structuredContent: structured.get(number) } : refusal(error);
  }
  return answers;
}

/**
 * The answers of `reads` ({ tool, input }), in order, read together on
 * `key`: recorded into one read envelope, which is sent once. A read refused
 * as it was recorded has its refusal; undefined where the envelope itself was
 * refused.
 */
async function readTogether(reads, key) {
  const opened = await mcp.call('CreateReadEnvelope', {}, { session: key });
  if (opened.isError) return undefined;
  const { envelope_handle } = JSON.parse(textOf(opened));
  const answers = [];
  const places = new Map();
  for (const { tool, input } of reads) {
    const answer = await mcp.call(tool, { ...input, envelope_handle }, { session: key });
    if (!answer.isError) places.set(JSON.parse(textOf(answer)).number, answers.length);
    answers.push(answer);
  }
  const sent = await mcp.call('ExecuteReadEnvelope', { envelope_handle }, { session: key });
  if (places.size === 0) return answers;
  return sent.isError ? undefined : placed(answers, places, sent);
}

/**
 * The answers of `reads` ({ tool, input }), in order. They are divided evenly
 * over the keys 0..parallel-1, each key's read together in one request; by
 * themselves where a key has one, and those whose request was refused whole.
 * Called only where no other work of the run holds a key.
 */
async function readMany(reads) {
  const groups = balancedGroups(reads, Math.min(parallel, reads.length));
  const answered = await inLanes(groups, async (group, key) => {
    const answers = (group.length > 1 ? await readTogether(group, key) : undefined) ?? group.map(() => undefined);
    for (const [at, { tool, input }] of group.entries()) {
      answers[at] ??= await mcp.call(tool, input, { session: key });
    }
    return answers;
  });
  return answered.flat();
}

/** What a read of `tool` answered: { read }, its data, or { failed }, why it has none. */
function settled(tool, answer, dataIn = dataOf) {
  try {
    return { read: dataIn(tool, answer) };
  } catch (error) {
    return { failed: String(error?.message ?? error) };
  }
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
    return hit === undefined ? undefined : { type: search.type, name: search.name, found: hit.object_type, ...packageOf(hit) };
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
 * A source read's text: the structured part's, the JSON text's `source`, or
 * the answer's text itself — a terse source read answers the code alone.
 */
function sourceIn(tool, answer) {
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
      ...(metadata.description ? { short_text: String(metadata.description) } : {}),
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
 * `entries` the request's entries as it lists them, a function module's with its `group`; `gaps` what it lists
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
      if (target !== undefined) {
        objects.push({ type: target.type, name: target.name });
        for (const entry of entries) {
          if (entry.pgmid === 'LIMU' && entry.type === 'FUNC' && entry.name === name) entry.group = { name: target.name, package: target.package ?? null };
        }
      } else {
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

// ---- the requests a mark names: in the system, and the development's ---------

/** What modifications and enhancements could not be read. */
const modificationGaps = [];

/** What the marks of the development's sources counted: found, counted, and dropped by rule. */
const markers = { found: 0, counted: 0, dropped_not_in_system: 0, dropped_foreign: 0, dropped_unread: 0 };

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
 * The requests among `numbers` the system holds, each read once:
 * { found, unread }, `found` each with its parent request ('' for a request
 * itself, the request of a task). One SAP answers with 404 is not in the
 * system; one refused in any other way is `unread`, with why: it may well be
 * there.
 */
async function requestsRead(numbers) {
  const answers = await inLanes(numbers, async (number, key) =>
    settled(
      'GetTransport',
      await mcp.call('GetTransport', { transport_number: number, include_objects: false, include_tasks: false, detail: 'terse' }, { session: key }),
    ),
  );
  const found = new Map();
  const unread = new Map();
  answers.forEach(({ read, failed }, at) => {
    if (failed === undefined) found.set(numbers[at], String(read.kind === 'task' ? (read.parent_request?.number ?? read.task?.parent ?? '') : '').toUpperCase());
    else if (!failed.includes('"status":404')) unread.set(numbers[at], failed);
  });
  return { found, unread };
}

/**
 * Checks the requests `numbers` the marks name, each once, into
 * `development.verdicts`: `own` (in the system, and one of the
 * development's requests or a task of one), `foreign` (in the system,
 * another's), `missing` (not in the system: a trace of a patch) or `unread`
 * (SAP refused to say: a gap). A request of the development is not asked
 * whether it is in the system: read, it is; refused, its refusal says what it
 * would say of any other. Where a mark is of none of them, each is read for
 * what it is: one that is a task makes its request the development's too.
 */
async function checkRequests(development, numbers) {
  // A request of the development whose read SAP refused proves nothing by being listed.
  const refusals = new Map(
    developmentGaps
      .filter((gap) => gap.code === 'transport_unread' && development.transports.includes(gap.transport))
      .map((gap) => [gap.transport, gap.message]),
  );
  const wanted = [...new Set(numbers)].filter((number) => !development.verdicts.has(number));
  const shaped = wanted.filter((number) => plainName(number, ''));
  for (const number of wanted) {
    if (!shaped.includes(number)) development.verdicts.set(number, 'missing');
  }
  if (shaped.length === 0) return;
  const owned = new Set(development.transports);
  for (const number of refusals.keys()) owned.delete(number);
  for (const entry of requestEntries) {
    if (entry.task !== undefined && owned.has(entry.request)) owned.add(entry.task);
  }
  const { found, unread } = await requestsRead(
    shaped.filter((number) => !owned.has(number) && !refusals.has(number)),
  );
  for (const [number, message] of unread) {
    modificationGaps.push({ transport: number, code: 'transport_unread', message: `marks name this request, and it could not be read: ${message}` });
  }
  const isOwn = (number) => owned.has(number) || (found.get(number) !== '' && owned.has(found.get(number)));
  if ([...found.keys()].some((number) => !isOwn(number))) {
    const own = await requestsRead(development.transports.filter((number) => plainName(number, '') && owned.has(number)));
    for (const parent of own.found.values()) if (parent !== '') owned.add(parent);
  }
  for (const number of owned) if (!found.has(number)) found.set(number, '');
  // Its refusal is a gap of the development already: a 404 says it is absent, anything else nothing.
  for (const [number, message] of refusals) {
    if (!message.includes('"status":404')) unread.set(number, message);
  }
  for (const number of shaped) {
    development.verdicts.set(
      number,
      unread.has(number) ? 'unread' : !found.has(number) ? 'missing' : isOwn(number) ? 'own' : 'foreign',
    );
  }
}

// ---- the enhancement implementations: their kind, and what they change ----------

/** The tool of an enhancement implementation, by the ADT type its package or a search names. */
const ENHANCEMENT_TOOLS = { 'ENHO/XHH': 'HOOK_IMPL', 'ENHO/XHB': 'BADI_IMPL' };

/**
 * The type of an enhancement implementation a list of objects names: SAP
 * files each kind as a class enhancement there, so the list tells no kind,
 * and the search names it.
 */
const listedKind = (type) => (type.startsWith('ENHO') ? 'ENHO' : type);

/** Why an enhancement the search names neither a source code plug-in nor a BAdI implementation is not read. */
const NO_ADT_READ = 'a class enhancement, or another kind ADT has no read for';

/** The ADT types (and packages) of the enhancement implementations `names`, which a request names without: a map name → { type, package }, found by the set's search. One SAP refused is a gap. */
async function enhancementTypes(names) {
  const types = new Map();
  for (const { wanted, target, failed } of await resolveAll(names.map((name) => ({ how: 'object', type: 'ENHO', name })))) {
    if (failed !== undefined) developmentGaps.push(packageGap(wanted, failed));
    else if (target !== undefined) types.set(wanted.name, { type: target.found, package: target.package });
  }
  return types;
}

/**
 * What the enhancement implementations `names` name, each by its metadata:
 * a map name → { objects, badis } — the objects with their usage, and the
 * BAdIs it implements with their classes. Read are those of a type ADT reads
 * (`types`, by name); one SAP refused is a gap, and not in the map.
 */
async function enhancementFacts(names, types) {
  const facts = new Map();
  const readable = names.filter((name) => ENHANCEMENT_TOOLS[types.get(name)] !== undefined);
  const answers = await inLanes(readable, async (name, key) =>
    settled(
      'GetEnhancementImpl',
      await mcp.call(
        'GetEnhancementImpl',
        { enhancement_name: name, enhancement_spot: types.get(name).slice('ENHO/'.length) === 'XHB' ? 'enhoxhb' : 'enhoxhh', part: 'metadata' },
        { session: key },
      ),
    ),
  );
  const named = ({ type, name }) => ({ object_type: type, object_name: name });
  answers.forEach(({ read, failed }, at) => {
    const name = readable[at];
    if (failed !== undefined) {
      modificationGaps.push({
        object_type: 'ENHO',
        object_name: name,
        code: 'enhancement_objects_unread',
        message: `what it changes, and the classes of its BAdIs, are not known: ${failed}`,
      });
      return;
    }
    const { objects = [], badi_implementations: badis = [] } = read.metadata;
    facts.set(name, {
      objects: objects.map((object) => ({
        ...named(object),
        usage: object.usage,
        ...(object.main_object === undefined ? {} : { main_object: named(object.main_object) }),
      })),
      badis: badis.map((badi) => ({ badi: badi.badi_definition ?? badi.name, class: (badi.implementing_class ?? '').toUpperCase() })),
    });
  });
  return facts;
}

/**
 * What an enhancement changes, by its facts: the object it hooks (a class,
 * an interface, a program or a function group; of an include, the one it is
 * named with), else the enhancement spot it implements; null when neither
 * is named.
 */
function changedBy(facts) {
  const hooked = facts.objects
    .filter((object) => object.usage === 'REDO')
    .flatMap((object) => (object.main_object === undefined ? [object] : [object, object.main_object]))
    .find((object) => Object.values(READ_TYPES).includes(object.object_type));
  const changed = hooked ?? facts.objects.find((object) => object.usage === 'EXTO');
  return changed === undefined ? null : `${changed.object_type} ${changed.object_name}`;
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

/** Why no modification is known where the development has no request. */
const NO_REQUESTS =
  'what the development modifies in standard objects is not known: modifications are found through the entries of its transport requests, and no request of it is known';

/**
 * What each standard source read came to, by `TYPE NAME`: `counted`, or why it
 * was dropped. One that was refused is not here: who reads the development
 * reads it again.
 */
const sourceOutcomes = {};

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
 * `unread_marks` (marks of requests that could not be read),
 * `marks_not_read` (any entry but an include or a program: its marks are
 * not read), `read_failed` (its source was refused: a gap that names it).
 */
async function modifiedSources() {
  if (development.transports.length === 0 && (development.packages.size > 0 || development.namespace !== undefined)) {
    developmentGaps.push({ code: 'modifications_unknown', message: NO_REQUESTS });
  }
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
  const reads = wanted.map((object) =>
    (object.type === 'PROG/I'
        ? { tool: 'GetInclude', input: { include_name: object.name } }
        : { tool: 'GetProgram', input: { program_name: object.name } }),
  );
  const answers = await readMany(reads);
  const sources = wanted.flatMap((object, at) => {
    const { read: text, failed } = settled(reads[at].tool, answers[at], sourceIn);
    if (text !== undefined) return [{ object, blocks: markedBlocks(text) }];
    why.set(object.key, 'read_failed');
    modificationGaps.push({
      object_type: object.type,
      object_name: object.name,
      code: 'read_failed',
      message: `whether the development modifies it is not known: ${failed}`,
    });
    return [];
  });
  await checkRequests(
    development,
    sources.flatMap((each) => each.blocks.map((block) => block.request)),
  );
  const found = [];
  for (const { object, blocks } of sources) {
    markers.found += blocks.length;
    const own = blocks.filter((block) => development.verdicts.get(block.request) === 'own');
    const foreign = blocks.filter((block) => development.verdicts.get(block.request) === 'foreign');
    markers.counted += own.length;
    markers.dropped_foreign += foreign.length;
    const unread = blocks.filter((block) => development.verdicts.get(block.request) === 'unread').length;
    markers.dropped_unread += unread;
    markers.dropped_not_in_system += blocks.length - own.length - foreign.length - unread;
    if (own.length === 0) {
      why.set(
        object.key,
        blocks.length === 0 ? 'no_marks' : foreign.length > 0 ? 'foreign_marks' : unread > 0 ? 'unread_marks' : 'patch_marks',
      );
    }
    sourceOutcomes[object.key] = why.get(object.key) ?? 'counted';
    if (own.length === 0 && foreign.length === 0) continue;
    found.push({ object: { type: object.type, name: object.name }, own, foreign });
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

/**
 * The objects a package listing names, each with the package it is listed
 * under (`listed_in`). A package SAP refused, and a node it listed without
 * loading it, are gaps in `gaps`: what they hold is not in the listing.
 */
function contentsOf(contents, gaps) {
  const items = [];
  for (const listing of contents.packages ?? []) {
    for (const error of listing.errors ?? []) {
      gaps.push({ package: listing.package_name, code: 'contents_unread', message: error.message });
    }
    for (const item of listing.items ?? []) {
      if (item.not_loaded === true) {
        gaps.push({
          package: item.package ?? listing.package_name,
          code: 'not_loaded',
          message: `SAP listed this without loading it: ${item.tech_name ?? item.uri ?? item.object_type ?? 'an unnamed node'}`,
        });
      } else {
        items.push({ ...item, listed_in: listing.package_name });
      }
    }
  }
  return items;
}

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

// The package hierarchy's objects, in one read of its packages' contents.
if (development.packages.size > 0) {
  const contents = await call(
        'GetPackageContents',
        { package_names: [...development.packages], detail: 'full' },
    0,
  );
  for (const item of contentsOf(contents, developmentGaps)) {
    if (item.is_package) continue;
    addMember(
      listedKind(String(item.object_type ?? '')),
      String(item.object_name ?? '').toUpperCase(),
      typeof item.package === 'string' ? item.package : item.listed_in,
    );
  }
}

// The requests' entries: an object of the hierarchy gets its requests; one
// outside it is a member when it is in the namespace. A part of a class is
// its class, a function module its group; another entry keeps its own type.
for (const entry of requestEntries) {
  const type =
    entry.pgmid === 'LIMU' && CLASS_PARTS.has(entry.type)
      ? 'CLAS/OC'
      : entry.pgmid === 'R3TR'
        ? (READ_TYPES[entry.type] ?? entry.type)
        : `${entry.pgmid} ${entry.type}`;
  const name = entry.pgmid === 'LIMU' && CLASS_PARTS.has(entry.type) ? entry.name.slice(0, 30).trim() : entry.name;
  const { group } = entry;
  if (group !== undefined && (members.has(`FUGR ${group.name}`) || (development.namespace !== undefined && group.name.startsWith(development.namespace)))) {
    addMember('FUGR/F', group.name, group.package ?? undefined, entry.request);
    continue;
  }
  const inNamespace = development.namespace !== undefined && name.startsWith(development.namespace);
  if (members.has(`${type.slice(0, 4)} ${name}`) || inNamespace) addMember(type, name, undefined, entry.request);
}

// ---- the enhancements: which tool, what they enhance -----------------------------

const enhancements = [...members.values()].filter((member) => member.kind === 'enhancement');
if (enhancements.length > 0) {
  // A request names an enhancement without its subtype: the search knows it, and the package.
  const unnamed = enhancements.filter((member) => member.object_type === 'ENHO');
  const types = await enhancementTypes(unnamed.map((member) => member.object_name));
  for (const member of unnamed) {
    const found = types.get(member.object_name);
    if (found === undefined) continue;
    member.object_type = found.type;
    member.package = member.package ?? found.package ?? null;
  }
  const facts = await enhancementFacts(
    enhancements.map((member) => member.object_name),
    new Map(enhancements.map((member) => [member.object_name, member.object_type])),
  );
  for (const member of enhancements) {
    member.tool = ENHANCEMENT_TOOLS[member.object_type] ?? null;
    const each = facts.get(member.object_name);
    if (each !== undefined) {
      member.objects = each.objects;
      member.badis = each.badis;
      member.changes = changedBy(each);
    }
    if (member.tool !== null) continue;
    modificationGaps.push({
      object_type: 'ENHO',
      object_name: member.object_name,
      code: 'enhancement_unread',
      message: member.object_type === 'ENHO' ? 'its kind is not known: the search named none' : NO_ADT_READ,
    });
  }
}

// ---- the modifications, by their marks -------------------------------------------

const boundary = [];
const modified = await modifiedSources();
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
      package_texts: Object.fromEntries([...packageFacts].filter(([, facts]) => facts.short_text !== undefined).map(([name, facts]) => [name, facts.short_text])),
      members: listed,
      boundary,
      markers,
      dropped_requests: droppedRequests,
      requests_checked: Object.fromEntries(development.verdicts),
      request_entries: requestEntries,
      // The marked blocks with their code: corpus takes them from here, and reads no such source again.
      modified_sources: modified.map(({ object, own, foreign }) => ({ object, own, foreign: foreign.map(blockFacts) })),
      source_outcomes: sourceOutcomes,
      gaps,
    }),
    description: `${label} / development`,
    mime_type: 'application/json',
  },
  0,
);

/**
 * What was not read, for the head of the answer: each kind of gap once,
 * `{ what, why }`, `what` naming all it concerns; where one kind has several
 * reasons `why` is the first, and the gaps stored with the result hold each.
 */
function unreadInAnswer(gaps) {
  const kinds = new Map();
  for (const gap of gaps) {
    if (!kinds.has(gap.code)) kinds.set(gap.code, { of: new Set(), reasons: new Set() });
    const { of, reasons } = kinds.get(gap.code);
    const name = gap.object_name ?? gap.name ?? (gap.package === undefined ? gap.transport : `package ${gap.package}`);
    const named = gap.target ?? gap.object ?? [gap.object_type, name].filter((each) => each !== undefined && each !== null).join(' ');
    if (named !== '') of.add([named, gap.user ?? gap.part].filter((each) => each !== undefined && each !== null).join(' / '));
    reasons.add(gap.message);
  }
  return [...kinds].map(([code, { of, reasons }]) => ({
    what: `not read or not known: ${of.size === 0 ? code.split('_').join(' ') : [...of].join(', ')}`,
    why: `${[...reasons][0]}${reasons.size === 1 ? '' : ` (the first of ${reasons.size} reasons)`}`,
  }));
}

// The answer: what was not read first, then the facts and where the parts are, beside the data (README, "What a script answers").
const unread = unreadInAnswer(gaps);
return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    development_uri: saved.uri,
    members: byKind,
    boundary: boundary.length,
    markers,
    dropped_requests: droppedRequests.length,
    gaps: gaps.length,
    routes: ['adt'],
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
        run: `${LIBRARY}where-used.js`,
        args: { development: saved.uri, targets: [{ type: '<type>', name: '<name>' }] },
        for: 'what inside and at the edge of the development uses a target',
      },
      { read: saved.uri, for: 'its members, each with its kind and package' },
    ],
  },
  data: { members: listed, boundary },
};

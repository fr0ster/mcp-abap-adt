/**
 * @script impact
 * @description Finds every object that uses the given one — a class (CLAS), interface (INTF),
 * program (PROG), include (INCL), function module (FUNC) or group (FUGR), table (TABL/DT),
 * structure (TABL/DS), table type (TTYP), data element (DTEL), domain (DOMA), CDS view (DDLS) or
 * dictionary view (VIEW/DV) — and builds the finished table of the uses: object, type, package,
 * for an include its main program as SAP's list names it, line number, the line of code and the
 * lines that complete its statement. The script itself collects all the data — SAP's where-used
 * list, the active source of each user, the lines that name the object — and builds the table
 * from it: the object's type and name are all it
 * needs, and the table is ready to report. Inside a development also who uses the users (the
 * reverse dependency graph, the impact of a change); stores the result in session resources,
 * returns their URIs. The users of one object with the line of each use are also the where-used
 * list's alone: at detail full, then the users' object identifiers, two calls and no run; the
 * script is for many objects, a corpus, a development's closure, or uses whose statements are
 * wanted whole.
 * @input {
 *   "type": "object",
 *   "description": "Who uses an object, with the line of code of each use: for a list of targets, or for the objects of a corpus, and who uses those users, up to the full closure inside a development (the reverse dependency graph, the impact of a change). Each use has its using object's type, name and package, for a using include the main program SAP's list names with it (one program, though an include can be part of several), the include, the line number, the code of that line and the lines before and after it that complete its ABAP statement. The users are SAP's where-used list: a use the list does not hold is not looked for. A line is found by the target's name in the user's active source, a literal too, so an indirect use, through a variable of the target's type, is not listed beside it. Where the source does not name the target the lines are SAP's. Use it to list every user of a class, a function module, an include, a table, …, and before a change, to see what it may touch; it collects all of it itself, so the table is final: the reads before it and after it are done. Each hop asks where-used for all its targets — a function module in its GROUP|FM form, always — in balanced groups, one call per group, the groups side by side: as many groups as the run's parallel calls (--script-parallel-calls, 16 by default), at most one per target. One call for many objects is one ADT batch, which SAP answers object after object, so the groups are what runs in parallel; a group whose call fails is the gap where_used_failed for each of its targets, the other groups' answers kept. A function module goes in a call of its own. Each target's list is read once. Then the sources the usages are in are read, each once for the hop whatever number of usages and targets it has, divided evenly over the run's parallel calls; each sends its sources' reads in one request (a read envelope, in compact a batch). An include of a function group is read alone, apart from its group. Function modules, and in core type groups, are read by themselves, as the envelopes leave them out. A Web Dynpro component, an enhancement and other types without a source tool have SAP's lines, as below. Every line that names the target — the whole word, in either case, outside a comment, a literal too — is a use, found_by name. For a usage whose source omits the target's name, or failed to read, the lines are asked from SAP by the usages' own identifiers, four to a call: found_by sap, with the element (a method) where SAP names one, whose own lines the number counts; where the source was read, the line is found from the element's first line and proved by SAP's text, and line is the include's own number; where proof fails, line is null and line_in_element SAP's number. Of the sources only the lines of the uses' statements are stored. The users that can themselves be used — classes, interfaces, programs, includes, function modules, structures, tables, table types, data elements, CDS views — are the next hop's targets; each is asked once. A use in lines the development modified has in_development true.",
 *   "properties": {
 *     "index": {"type": "string", "dataKind": "corpus-index", "description": "With index: the URI of a corpus index (index_uri): the classes, interfaces and programs of its development, and the function modules of its development's function groups, are the targets (with what its development changes); a standard object it read only to explain them — called, or an outline one step outside — stays out (its users belong elsewhere), as does one another development alone modified. A group's modules are its outline's, those whose source went unread too. Give this or targets."},
 *     "targets": {"type": "array", "items": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}, "container": {"type": "string", "enum": ["program", "function_group"]}}, "required": ["type", "name"]}, "description": "With targets: the objects whose users are wanted, each { type, name }: type CLAS (class), INTF (interface), PROG (program), INCL (include), FUNC (function module, its name GROUP|FM, or with group, or the group found by a search), FUGR (function group), TABL/DT (table), TABL/DS (structure), TTYP (table type), DTEL (data element), DOMA (domain), DDLS (CDS view), VIEW/DV (dictionary view), PROG/PX (text elements, with container: whose they are, program or function_group; a target lacking it is a gap), or the ADT code of any other type the where-used list takes. A target given twice is one; a function module that is missing, or in another group, is a gap and the other targets are searched."},
 *     "development": {"type": "string", "dataKind": "development", "description": "The URI of the development the walk stays in (development.js's development_uri, or a corpus index with one); default the index's, else the one around the first target, from packages, transports and namespace — the scope, given in its place. A user inside it is followed to the closure; a user outside it is shown with its lines, and its own users are not searched."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "With a scope: the development's packages, each with its subpackages (default the first target's main package; none for a standard target)."},
 *     "transports": {"type": "array", "items": {"type": "string"}, "description": "With a scope: the development's transport requests (default those in the first target's version history)."},
 *     "namespace": {"type": "string", "description": "With a scope: the development's namespace (default the first target's)."},
 *     "depth": {"type": "integer", "description": "At most this many hops of users (1: the direct users only); absent, the walk goes on inside the development until no new user is found (a standard first target has no development of its own unless packages, namespace or development say otherwise: its direct users are shown and not followed)."}
 *   },
 *   "anyOf": [{"required": ["index"]}, {"required": ["targets"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { uses }: { target, uses } each, one row per use as in uses_uri; empty where no user is named. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. What was found and how it was established (evidence), counts, and the URIs. uses_uri, where one target has users: all its uses, one row per use in the order of SAP's list, each { type, name, package, program, include, line, code, before, after } (a function module with its function_group): program, of a program or an include, names the program itself or the one main program SAP's list names with the include, which can be part of others too (the include's own name where SAP names no other); include is there where it is not the object itself; package_of names the main program whose package is given, where SAP names none for the include; code is the source's own line at that number, before and after the other lines of its statement, each { line, text }, absent where the statement is that line alone; left_out names the lines between that belong to other parts of a chain; note says what is not known. overview_uri, where there are several targets or packages: read it first: each target with its counts and the URI of its rows, and of its rows by the users' package, each with its size in characters; uses_uri is then the source for a script or a table a script makes. gaps_uri, where something is missing: what and why. graph_uri: the whole record for a script, JSON { targets, development, lines, nodes, edges, gaps, by_depth }, a node of a program or an include with its program, each edge { target, user, package, include, line, statement, element, found_by }, in_development true in lines the development modified in a standard object: line the number in the include, null with line_in_element (SAP's number, which may count from the start of element, a method) where the include's is not known; found_by 'name' (the line names the target), 'sap' (SAP's own line) or null (a use not in code, or a gap). graph_parts, where the store refused that record whole for its bound of one resource (not_stored: graph_not_stored with the store's words; graph_uri is then absent): the URIs of its parts in order, the first the record without its edges (where the store refused that too, without its nodes, gaps and edges, then its nodes and its gaps in { first, last, nodes } and { first, last, gaps } parts), each next { first, last, edges }, the edges first to last of it. A list of uses, the gaps or the overview the store refused whole is at its URI in pieces, { description, parts }: the URIs of its parts in order. not_stored also names each item the store refused alone (piece_not_stored), left out. The judgement of the impact is the reader's. resources lists the resources to read first with a line saying what each holds, and next the steps that read on. evidence says in sentences made from the run's counts what was established: what is missing, by name, first; the list the users come from and whether it holds as many usages as SAP counts; how many active sources were read of how many; how many lines were found and in which statements; and where the knowledge ends — the search covers SAP's list alone. counts: targets, users, edges, gaps, boundary. cautions is there only where one applies, with its number of lines: names that stand in a literal alone, lines of SAP's whose statement is unknown. The bounds of a statement are its own, from its periods, its chain colon and commas, its literals and comments; of a chain (INCLUDE: a, b.) a row has the lines of the keyword up to the colon and those of the part the use is in, left_out { first_line, last_line }. note covers a line of SAP's whose source went unread, a use outside code, a CDS source, native SQL. Where the overview is there, stored_in and next send to it first, then to the package or object needed. A record in pieces: each piece the record's other members with first, last and its list's items from first to last, halved until the store takes each (an empty list has zero pieces); the pieces' list carries not_stored too; a slice of call-graph and of dependency-graph is stored so too. graph_uri's record is <targets> / reverse dependency graph, <targets> the corpus's name or the first target; lines says how the lines were found, in words; by_depth the targets and users of each hop. A node is { id, type, name, package, depth, in_development, boundary }, a part of a Web Dynpro component named <COMPONENT>|<NAME>; an edge exists per line a user uses a target on (a use outside code, in a table or a data element, lacks the last five members and is a use, outside the gaps). The gaps by code: where_used_unserved (the corpus's enhancements SAP serves zero where-used lists for, a class enhancement; one gap names them), target_not_found, where_used_failed (SAP refused the list), usages_missing (SAP counts more usages than its list holds), user_unresolved (a usage SAP names zero objects for), package_lookup_failed (a user's or the first target's package lookup failed), lines_failed (the line read was refused, for the usages it was refused for) and line_absent (a usage lacking a line, or a statement SAP gave lacking one), the last two with the user and the addresses of its usages; and the gaps of the corpus index or the development it was given, as they state them.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "evidence": {"type": "string", "description": "What the run established, from its own counts: what is missing first, where the list comes from and whether it is whole, the sources read, the lines found, and where its knowledge ends."},
 *         "cautions": {"type": "array", "items": {"type": "string"}, "description": "Only where one applies to this result: each with the number of lines it applies to."},
 *         "uses_uri": {"type": "string"},
 *         "overview_uri": {"type": "string"},
 *         "gaps_uri": {"type": "string"},
 *         "graph_uri": {"type": "string"},
 *         "graph_parts": {"type": "array", "items": {"type": "string"}},
 *         "not_stored": {"type": "array"},
 *         "targets": {"type": "integer"},
 *         "users": {"type": "integer"},
 *         "edges": {"type": "integer"},
 *         "gaps": {"type": "integer"},
 *         "boundary": {"type": "integer"},
 *         "routes": {"type": "array", "items": {"enum": ["adt", "library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["evidence", "targets", "users", "edges", "gaps", "boundary", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"uses": {"type": "array"}}, "required": ["uses"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Finds every user of an object, each use with its place in the code, and inside a development who uses the users.
 * @calls HandlerResource read
 * @calls HandlerSearch where_used
 * @calls [HandlerBatch]
 * @calls HandlerSearch search_object
 * @calls HandlerRead versions
 * @calls HandlerRead PACKAGE
 * @calls [HandlerRead]
 * @calls HandlerRead TRANSPORT
 * @calls HandlerResource write
 * @route adt
 * @route library
 * @set compact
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

/**
 * Writes `text` as a session resource described `description` on `key`:
 * { uri }, or { refused } with the store's words where the store refuses it
 * for its bound of one resource (`resource_too_large`, the server operator's
 * to raise). Any other refusal is an error.
 */
async function storedAs(text, description, key) {
  const answer = await mcp.call('HandlerResource', { action: 'write', kind: 'transfer', text, description, mime_type: 'application/json' }, { session: key });
  const words = textOf(answer);
  if (!answer.isError) return { uri: JSON.parse(words).uri };
  const refusal = words.startsWith('{') ? JSON.parse(words) : undefined;
  if (refusal?.error === 'resource_too_large') return { refused: String(refusal.message ?? refusal.error) };
  throw new Error(`HandlerResource write: ${words}`);
}

/** The gap of a whole graph the store refused: `held` names the resources that hold it instead. */
const notStoredGap = (what, refused, held) => ({
  code: 'graph_not_stored',
  message: `the ${what}, whole, is not stored: ${refused}; ${held} hold all of it`,
});

/**
 * Writes the edges `edges` of the record as one part, or, where the store
 * refuses it, its two halves the same way: the URIs in order. A single edge
 * the store refuses is an error.
 */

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
/** The gap of a piece of a record the store refused alone: it is left out. */
const pieceGap = (what, refused) => ({ code: 'piece_not_stored', message: `${what} is not stored: ${refused}; it is left out` });

/**
 * Stores `items`, the list `name` of a record, in pieces the store takes:
 * each `head` with `first` and `last` (places in the list, from 1) and its
 * items, as `textOf` writes it, halved where the store refuses it. Answers
 * { uris, gaps }: the pieces' URIs in order, and a gap for each item the
 * store refuses alone.
 */
async function storedPieces({ head, name, items, description, words = name, key, textOf = JSON.stringify }, first = 0) {
  const last = first + items.length;
  const written = await storedAs(textOf({ ...head, first: first + 1, last, [name]: items }), `${description}, ${words} ${first + 1} to ${last}`, key);
  if (written.uri !== undefined) return { uris: [written.uri], gaps: [] };
  if (items.length < 2) return { uris: [], gaps: [pieceGap(items.length === 0 ? description : `${description}, ${words} ${first + 1}`, written.refused)] };
  const half = Math.ceil(items.length / 2);
  const before = await storedPieces({ head, name, items: items.slice(0, half), description, words, key, textOf }, first);
  const after = await storedPieces({ head, name, items: items.slice(half), description, words, key, textOf }, first + half);
  return { uris: [...before.uris, ...after.uris], gaps: [...before.gaps, ...after.gaps] };
}

/**
 * Stores a record — `head` with each of `lists` ([name, items]) — whole, as
 * `text` (else as `textOf` writes it), where the store takes it; else each
 * list in pieces (`storedPieces`) and, in the record's place, the list of
 * its parts to read in order ({ description, parts, not_stored? }). Answers
 * { uri, gaps }: the gaps of what the store refused alone. Where it refuses
 * the list of parts too, the first part stands in its place, with a gap.
 */
async function storedRecord({ head, lists, description, key, textOf = JSON.stringify, text = textOf({ ...head, ...Object.fromEntries(lists) }) }) {
  const written = await storedAs(text, description, key);
  if (written.uri !== undefined) return { uri: written.uri, gaps: [] };
  const pieced = lists.filter(([, items]) => items.length > 0);
  const parts = [];
  const gaps = [];
  for (const [name, items] of pieced.length === 0 ? lists.slice(0, 1) : pieced) {
    const pieces = await storedPieces({ head, name, items, description, key, textOf });
    parts.push(...pieces.uris);
    gaps.push(...pieces.gaps);
  }
  const index = await storedAs(JSON.stringify({ description, parts, ...(gaps.length === 0 ? {} : { not_stored: gaps }) }), `${description}: its parts, read in order`, key);
  if (index.uri !== undefined) return { uri: index.uri, gaps };
  return { uri: parts[0], gaps: [...gaps, pieceGap(`the list of the parts of ${description}`, index.refused)] };
}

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
 * answer has an error.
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
  for (const { number, error, ...answer } of entries) {
    answers[places.get(number)] = error === undefined ? { ...answer, structuredContent: structured.get(number) } : refusal(error);
  }
  return answers;
}

/**
 * The answers of `reads` ({ tool, input }), in order, read together on
 * `key`: recorded in that key's batch, which is sent once. A read refused as
 * it was recorded has its refusal; undefined where the batch itself was
 * refused.
 */
async function readTogether(reads, key) {
  const batch = (input) => mcp.call('HandlerBatch', input, { session: key });
  if ((await batch({ action: 'begin' })).isError) return undefined;
  const answers = [];
  const places = new Map();
  for (const { tool, input } of reads) {
    const answer = await mcp.call(tool, input, { session: key });
    // A recorded call is numbered in its order, from 1; a refused one is not recorded.
    if (!answer.isError) places.set(places.size + 1, answers.length);
    answers.push(answer);
  }
  const ended = await batch({ action: 'end' });
  if (places.size === 0) return answers;
  if (ended.isError) return undefined;
  const sent = await batch({ action: 'answers', numbers: [...places.keys()] });
  return sent.isError ? undefined : placed(answers, places, sent);
}

/**
 * The answers of `reads` ({ tool, input }), in order. They are divided evenly
 * over the keys 0..parallel-1, each key's read together in one request; by
 * themselves where a key has one, or where such a request is refused whole.
 * Called only where no other work of the run holds a key.
 */
async function readMany(reads) {
  const groups = balancedGroups(reads, Math.min(parallel, reads.length));
  const answered = await inLanes(groups, async (group, key) => {
    const together = group.length > 1 ? await readTogether(group, key) : undefined;
    if (together !== undefined) return together;
    const answers = [];
    for (const { tool, input } of group) answers.push(await mcp.call(tool, input, { session: key }));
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
  if (search.how === 'name') {
    const hit = hits.find((each) => each.package);
    return hit === undefined ? undefined : { type: hit.object_type, name: search.name, package: hit.package };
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
 * Each wanted name's object, one search per name, read together
 * (`readMany`): `{ wanted, target }`,
 * target undefined where nothing of that name was found; `{ wanted,
 * failed }` where its search failed.
 */
async function resolveAll(searches) {
  const answers = await readMany(
    searches.map((search) => ({
      tool: 'HandlerSearch',
      input: {
        action: 'search_object',
        query: search.name,
        ...(typeOfSearch(search) === undefined ? {} : { object_type: typeOfSearch(search) }),
        detail: 'full',
      },
    })),
  );
  return searches.map((search, at) => {
    const { read, failed } = settled('HandlerSearch', answers[at]);
    if (read === undefined) return { wanted: search, failed };
    const hits = read.items.filter((item) => String(item.object_name ?? '').toUpperCase() === search.name);
    return { wanted: search, target: targetOfHit(search, hits) };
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
    'HandlerRead',
      { object_type: 'PACKAGE', object_name: name, part: 'metadata', detail: 'medium' },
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
 * `entries` the request's entries as it lists them, a function module's with its `group`; `gaps` what it lists
 * nameless, each function module whose group was not found, or why the
 * request itself was not read.
 */
async function transportsObjects(numbers) {
  const answers = (
    await readMany(
      numbers.map((number) => ({
        tool: 'HandlerRead',
        input: { object_type: 'TRANSPORT', object_name: number, detail: 'medium' },
      })),
    )
  ).map((answer) => settled('HandlerRead', answer));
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

/** The requests in the root's version history (HandlerRead part versions): none for a type without one. */
async function transportsOf(root) {
  const kinds = { 'CLAS/OC': 'CLASS', 'INTF/OI': 'INTERFACE', 'PROG/P': 'PROGRAM' };
  const kind = kinds[root.type];
  if (kind === undefined) return [];
  try {
    const read = await call('HandlerRead', { object_type: kind, object_name: root.name, part: 'versions', detail: 'medium' }, 0);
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
  const read = JSON.parse((await call('HandlerResource', { action: 'read', uri }, 0)).text);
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
const TARGET_TYPES = {
  CLAS: 'CLAS/OC',
  INTF: 'INTF/OI',
  PROG: 'PROG/P',
  INCL: 'PROG/I',
  FUNC: 'FUGR/FF',
  FUGR: 'FUGR/F',
  DTEL: 'DTEL/DE',
  DOMA: 'DOMA/DD',
  TTYP: 'TTYP/DA',
  DDLS: 'DDLS/DF',
};

/**
 * A target as HandlerSearch's where_used names it: a function module's
 * group in `parent_name`, the holder of text elements in `parent_type`
 * (PROG for a program, FUGR for a function group).
 */
const whereUsedItem = ({ object_type, object_name, container }) => {
  const bar = String(object_name).indexOf('|');
  return {
    object_type,
    ...(bar < 0 ? { object_name } : { parent_name: object_name.slice(0, bar), object_name: object_name.slice(bar + 1) }),
    ...(container === undefined ? {} : { parent_type: container === 'program' ? 'PROG' : 'FUGR' }),
  };
};

/** A where-used target: { object_type, object_name }, a function module as GROUP|FM, text elements with their `container`. */
const targetKey = (target) => `${target.object_type} ${target.object_name}${target.container === undefined ? '' : ` (${target.container})`}`;
/** Whose text elements a target PROG/PX names. */
const CONTAINERS = new Set(['program', 'function_group']);

/** The lines of standard programs and includes the development modified, by the name of the source: [first, last] each. */
const modifiedLines = new Map();
/** Keeps the blocks, each { first_line, last_line, held_by? }, of the source `name`, and where the corpus holds each. */
const keepModified = (name, blocks) => {
  const keep = (source, first, last) => modifiedLines.set(source, [...(modifiedLines.get(source) ?? []), [first, last]]);
  for (const block of blocks) {
    keep(name, block.first_line, block.last_line);
    // Where the corpus holds the block in another source's unit (a function
    // module's own include as the module), SAP names a use at that source:
    // its lines there are the development's too.
    for (const held of block.held_by ?? []) {
      const source = readOf(held.include)?.include ?? held.include;
      if (source !== name) keep(source, held.first_line, held.last_line);
    }
  }
};
/** Whether line `line` of `source`, a program's or an include's name, is the development's. */
const isModified = (source, line) => line !== null && (modifiedLines.get(source) ?? []).some(([first, last]) => first <= line && line <= last);

/** The user types followed in turn: those whose own users where-used reads. */
const FOLLOWED = new Set(['CLAS/OC', 'INTF/OI', 'PROG/P', 'PROG/I', 'FUGR/FF', 'TABL/DS', 'TABL/DT', 'TTYP/DA', 'DTEL/DE', 'DDLS/DF']);

/** The enhancement implementations where-used is served for: a source code plug-in and a BAdI implementation. */
const SEARCHED_ENHANCEMENTS = new Set(['ENHO/XHH', 'ENHO/XHB']);

let label;
const roots = [];
/** The corpus's enhancements of another kind, a class enhancement: no where-used is asked of them. */
const unsearched = [];
let indexDevelopment;
if (args.index !== undefined) {
  const index = JSON.parse((await call('HandlerResource', { action: 'read', uri: args.index }, 0)).text);
  label = index.corpus;
  indexDevelopment = index.development;
  // What the corpus lacks may be a target, or a user, that is not here.
  developmentGaps.push(...(index.gaps ?? []));
  for (const object of [...index.objects, ...(index.changes_elsewhere ?? [])]) if (object.modifications !== undefined) keepModified(object.object_name, object.modifications);
  // The corpus's own objects (in its development) and what its development
  // changes, a standard object it modified among them: an object read only to explain them — one it
  // calls, read whole or as an outline, a plug-in of others — is no target;
  // its users are not the corpus's.
  const read = index.objects.filter((object) => object.depth === 0 || object.in_development === true);
  const groups = read.filter((object) => object.object_type === 'FUGR/F');
  const groupData = await inLanes(groups, async (object, key) =>
    JSON.parse((await call('HandlerResource', { action: 'read', uri: object.uri }, key)).text),
  );
  for (const object of read) {
    if (object.object_type === 'FUGR/F') continue;
    if (object.object_type.startsWith('ENHO') && !SEARCHED_ENHANCEMENTS.has(object.object_type)) {
      unsearched.push(`${object.object_type} ${object.object_name}`);
      continue;
    }
    const modified = object.kind === 'modification' || object.in_development === false;
    roots.push({ object_type: object.object_type, object_name: object.object_name, ...(modified ? { outside: true } : {}) });
  }
  if (unsearched.length > 0) {
    gaps.push({ target: unsearched.join(', '), code: 'where_used_unserved', message: 'SAP serves no where-used list for an enhancement of this kind, so none was asked for' });
  }
  groupData.forEach((data, at) => {
    // Its outline names every module, one whose source was refused too.
    const named = data.elements.filter((element) => element.type.endsWith('/FF')).map((element) => element.name.toUpperCase());
    const read = data.units.filter((unit) => unit.level === 'function').map((unit) => unit.name);
    for (const name of new Set([...read, ...named])) roots.push({ object_type: 'FUGR/FF', object_name: `${groups[at].object_name}|${name}` });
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
    } else if (type !== 'PROG/PX') {
      wanted.push({ object_type: type, object_name: name });
    } else if (CONTAINERS.has(given.container)) {
      wanted.push({ object_type: type, object_name: name, container: given.container });
    } else {
      // Where-used refuses a whole call for one such target: it is its own gap, the others are searched.
      gaps.push({ target: `${type} ${name}`, code: 'container_missing', message: 'whose text elements they are is not said: container is program or function_group' });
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
  for (const member of development.members) if (member.kind === 'modification') keepModified(member.object_name, member.blocks);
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

// ---- the program of an include, and a package SAP's list leaves out ----------------

/** The types of an include: code that has its context, its data and its types, from a program it is part of. */
const INCLUDE_TYPES = new Set(['PROG/I', 'FUGR/I']);

/** The program SAP's list names with a program or an include (`ABAPFullName;<program>;<include>;…`): one, the include itself where it names no other; undefined for any other user. */
function programNamedBy(item) {
  if (item.object_type !== 'PROG/P' && !INCLUDE_TYPES.has(item.object_type)) return undefined;
  const [kind, program = ''] = String(item.object_identifier ?? '').split(';').map((part) => part.trim());
  if (kind === 'ABAPFullName' && program !== '') return program;
  return item.object_type === 'PROG/P' ? item.object_name : undefined;
}

/** The main program whose package a user is given, by the user's id, where SAP names none for the include itself. */
const packageFrom = new Map();

/**
 * Gives each user of `pairs` SAP's list names without its package the one a
 * search of its name finds — whatever type SAP files it under: an include of
 * a user exit group is filed under the group's own kind —; an include no search finds (one of a
 * logical database) the package of the program SAP's list names with it, which
 * `packageFrom` keeps. What none is found for is a gap.
 */
async function readPackages(pairs) {
  const lacking = pairs.filter(({ user }) => !user.package);
  if (lacking.length === 0) return;
  const find = async (wanted) => {
    const names = [...new Set(wanted)];
    const answers = names.length === 0 ? [] : await resolveAll(names.map((name) => ({ how: 'name', name })));
    return new Map(names.map((name, at) => [name, answers[at]]));
  };
  const nameOf = (user) => String(user.object_name).toUpperCase();
  const own = await find(lacking.map(({ user }) => nameOf(user)));
  const programOf = (user) => {
    const program = INCLUDE_TYPES.has(user.object_type) && own.get(nameOf(user)).target === undefined ? programNamedBy(user) : undefined;
    return program === nameOf(user) ? undefined : program;
  };
  const programs = await find(lacking.map(({ user }) => programOf(user)).filter((program) => program !== undefined));
  for (const { target, user } of lacking) {
    const found = own.get(nameOf(user));
    const program = programOf(user);
    user.package = found.target?.package ?? programs.get(program)?.target?.package;
    if (user.package === undefined) {
      gaps.push({ target: targetKey(target), user: idOfUser(user), code: 'package_unknown', message: `its package is not known: ${found.failed ?? "SAP's list and its search name none"}` });
    } else if (program !== undefined) packageFrom.set(idOfUser(user), program);
  }
}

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

/** A target's name in its parts: `{ name }`, with the function group of a module, the component of a Web Dynpro part. */
function namedParts(type, name) {
  const cut = name.indexOf('|');
  if (cut === -1) return { name };
  return { name: name.slice(cut + 1), [type === 'FUGR/FF' ? 'function_group' : 'component']: name.slice(0, cut) };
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
        'HandlerSearch',
        { action: 'where_used', object_identifiers: pack, detail: 'full' },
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

/** The main program of a function group: SAPL<group>, in the group's namespace. */
function mainProgramOf(group) {
  const cut = group.lastIndexOf('/') + 1;
  return `${group.slice(0, cut)}SAPL${group.slice(cut)}`;
}

/**
 * The read that answers a source, by the source's address: `{ source, include, address,
 * tool, input, together, cds }`, `source` the same for one source however its
 * address is spelled, `include` the name of the include it is, `together` false for a read batch mode does not
 * record (the function modules, whose group is checked first), `cds` for a source in CDS words. Undefined where no tool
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
  const read = (object_type, input, more) => ({
    source: `${object_type} ${JSON.stringify(input)}`,
    include: name,
    address: main,
    tool: 'HandlerRead',
    input: { object_type, part: 'source', ...input },
    together: true,
    cds: false,
    ...more,
  });
  switch (`${area} ${kind}`) {
    case 'OO CLASSES': {
      if (part !== 'INCLUDES' || inner === 'MAIN') {
        return read('CLASS', { object_name: name }, { address: `${address.split('/').slice(0, 7).join('/')}/source/main` });
      }
      const type = {
        DEFINITIONS: 'definitions',
        IMPLEMENTATIONS: 'implementations',
        MACROS: 'macros',
        TESTCLASSES: 'testclasses',
      }[inner];
      return type === undefined ? undefined : read('CLASS', { object_name: name, include: type }, { include: `${name} (${inner.toLowerCase()})`, address });
    }
    case 'OO INTERFACES':
      return read('INTERFACE', { object_name: name });
    case 'PROGRAMS PROGRAMS':
      return read('PROGRAM', { object_name: name });
    case 'PROGRAMS INCLUDES':
      return read('INCLUDE', { object_name: name });
    case 'FUNCTIONS GROUPS':
      if (part === 'INCLUDES') return read('INCLUDE', { object_name: inner }, { include: inner });
      if (part === 'FMODULES') {
        return read('FUNCTION_MODULE', { object_name: inner, parent_name: name }, { include: inner, together: false });
      }
      return read('FUNCTION_GROUP', { object_name: name }, { include: mainProgramOf(name) });
    case 'BO BEHAVIORDEFINITIONS':
      return read('BEHAVIOR_DEFINITION', { object_name: name }, { cds: true });
    case 'DDIC TYPEGROUPS':
      return read('TYPE_GROUP', { object_name: name });
    case 'DDIC DDL':
      return read('DDL', { object_name: part }, { include: part, cds: true });
    case 'DDIC DDLX':
      return read('METADATA_EXTENSION', { object_name: part }, { include: part, cds: true });
    case 'DDIC SRVD':
      return read('SERVICE_DEFINITION', { object_name: part }, { include: part, cds: true });
    default:
      return undefined;
  }
}

/** What opens a literal, a string template or a comment in a line of ABAP. */
const OPENING = ["'", '`', '|', '"'];

/** The periods, colons and commas of a line that is code alone, each `{ char, at }`, in order. */
function marksIn(line) {
  const marks = [];
  for (const char of ['.', ':', ',']) {
    for (let at = line.indexOf(char); at !== -1; at = line.indexOf(char, at + 1)) marks.push({ char, at });
  }
  return marks.length > 1 ? marks.sort((a, b) => a.at - b.at) : marks;
}

/**
 * One line of ABAP, read by plain code: `{ end, marks, literals }` — `end`
 * where its comment starts (a `*` in column 1, a `"` outside a literal), its
 * length without one; `marks` the periods, colons and commas of its code,
 * each `{ char, at }`; `literals` the stretches of text in literals, each
 * `[from, to]`. `open` is what stands open at its start and is left as it
 * stands at its end: only the code inside a string template, `{ … }`, goes on
 * over a line's end.
 */
function readLine(line, open) {
  if (line.startsWith('*')) return { end: 0, marks: [], literals: [] };
  // The most lines hold no literal and no comment: their marks are found at once.
  if (open.length === 0 && !OPENING.some((char) => line.includes(char))) return { end: line.length, marks: marksIn(line), literals: [] };
  const marks = [];
  const literals = [];
  let end = line.length;
  let text = 0;
  for (let at = 0; at < line.length; at += 1) {
    const char = line[at];
    const within = open[open.length - 1];
    if (within === "'" || within === '`') {
      if (char === within) {
        open.pop();
        literals.push([text, at]);
      }
    } else if (within === '|') {
      if (char === '\\') at += 1;
      else if (char === '|' || char === '{') {
        literals.push([text, at]);
        if (char === '|') open.pop();
        else open.push(char);
      }
    } else if (char === '"') {
      end = at;
      break;
    } else if (char === "'" || char === '`' || char === '|') {
      open.push(char);
      text = at + 1;
    } else if (char === '}' && within === '{') {
      open.pop();
      text = at + 1;
    } else if (within === undefined && (char === '.' || char === ':' || char === ',')) {
      marks.push({ char, at });
    }
  }
  if (open.length > 0 && open[open.length - 1] !== '{') open.length = 0;
  return { end, marks, literals };
}

/** The blocks of code that is not ABAP, by the word of the line that ends each. */
function foreignAfter(words) {
  if (words[0] === 'EXEC' && words[1] === 'SQL') return 'ENDEXEC';
  const by = words.indexOf('BY');
  return words[0] === 'METHOD' && by !== -1 && words[by + 1] === 'DATABASE' ? 'ENDMETHOD' : undefined;
}

/**
 * The statements of an ABAP source around its line `near`, in order: those
 * from the nearest line above that holds a period — from the first line in a
 * source with native SQL (`mixed`), whose blocks are told from above — to the
 * end of the one `near` is in. Each `{ from, last, parts, foreign }` — `from` its first place `{ line, at }`, `last` its last line,
 * the one of its period; `parts`, of a chain, what its colon and its commas
 * divide, each with its own `from` and `last`, and `colon` its place;
 * `foreign` for a block of native SQL, whose statements are not told apart.
 * `read` is what `readLine` gave of each line.
 */
function statementsOf({ lines, read, mixed }, near) {
  let first = mixed ? 0 : near - 1;
  while (first > 0 && !read[first].marks.some((mark) => mark.char === '.')) first -= 1;
  const statements = [];
  let current;
  let ends;
  const begun = (from) => {
    current = { from, last: from.line };
    statements.push(current);
  };
  for (let line = Math.max(first, 0); line < lines.length && (line <= near || current !== undefined); line += 1) {
    const { end, marks } = read[line];
    const code = lines[line].slice(0, end);
    if (ends !== undefined) {
      if (!code.trim().toUpperCase().startsWith(ends)) {
        if (current === undefined) begun({ line, at: 0 });
        current.foreign = true;
        current.last = line;
        continue;
      }
      ends = undefined;
      current = undefined;
    }
    let at = 0;
    for (const mark of [...marks, { at: end }]) {
      const stretch = code.slice(at, mark.at);
      const held = stretch.trimStart();
      if (held !== '') {
        const from = { line, at: mark.at - held.length };
        if (current === undefined) begun(from);
        const part = current.parts?.[current.parts.length - 1];
        if (part !== undefined) part.from ??= from;
      }
      at = mark.at + 1;
      if (current === undefined) continue;
      const part = current.parts?.[current.parts.length - 1];
      if (held !== '' || mark.char !== undefined) {
        current.last = line;
        if (part?.from !== undefined) part.last = line;
      }
      if (mark.char === ':' && current.parts === undefined) {
        current.colon = { line, at: mark.at };
        current.parts = [{}];
      } else if (mark.char === ',' && current.parts !== undefined) {
        current.parts.push({});
      } else if (mark.char === '.') {
        const words = codeFrom(lines, read, current, line).split(' ').filter((word) => word !== '');
        ends = foreignAfter(words.map((word) => (word.endsWith('.') ? word.slice(0, -1) : word)));
        current = undefined;
      }
    }
  }
  return statements;
}

/** The code of `statement` up to the end of line `last`, upper case, its comments left out. */
function codeFrom(lines, read, statement, last = statement.last) {
  const { line: first, at } = statement.from;
  return lines
    .slice(first, last + 1)
    .map((line, offset) => line.slice(offset === 0 ? at : 0, read[first + offset].end).trim())
    .join(' ')
    .toUpperCase();
}

/** Whether the place `one` is at or before `other`. */
const upTo = (one, other) => one.line < other.line || (one.line === other.line && one.at <= other.at);

/**
 * A source's lines as they are looked through: `{ lines, code, cds, read,
 * mixed }`. `code` is each line upper case with its comment left out; `mixed`
 * whether native SQL may stand in it.
 */
function sourceIn(text, cds) {
  const lines = text.split('\n');
  if (cds) return { lines, cds, code: codeOfCds(lines) };
  const open = [];
  const read = lines.map((line) => readLine(line, open));
  const code = lines.map((line, at) => line.slice(0, read[at].end).toUpperCase());
  return { lines, cds, code, read, mixed: code.some((line) => line.includes('EXEC SQL') || line.includes('BY DATABASE')) };
}

/** The statement of `source` that the place `{ line, at }` is in; undefined where it is in none. */
function statementAt(source, place) {
  const found = statementsOf(source, place.line).findLast((each) => upTo(each.from, place));
  return found !== undefined && place.line <= found.last ? found : undefined;
}

/** The stretches of lines, each `[first, last]`, that make up `statement` around `place`: of a chain, its keyword up to the colon and the part the place is in. */
function stretchesOf(statement, place) {
  if (statement.parts === undefined || upTo(place, statement.colon)) return [[statement.from.line, statement.last]];
  const part = statement.parts.findLast((each) => each.from !== undefined && upTo(each.from, place));
  return [
    [statement.from.line, statement.colon.line],
    [part.from.line, part.last],
  ];
}

/**
 * The line `line` (from 0) of `source` as a use: `{ code, before, after,
 * left_out, note }` — the line as it is written, the other lines of the
 * statement each place of `places` (columns of the line) is in, and the
 * stretches of lines between them that belong to other parts of a chain.
 */
function lineOfUse(source, line, places) {
  const use = { code: source.lines[line] };
  if (source.cds) return { ...use, note: 'a CDS source: it has no ABAP statement' };
  const wanted = new Set([line]);
  for (const at of places) {
    const statement = statementAt(source, { line, at });
    if (statement?.foreign) return { ...use, note: 'in native SQL: where its statement begins and ends is not known' };
    if (statement === undefined) continue;
    for (const [first, last] of stretchesOf(statement, { line, at })) {
      for (let each = first; each <= last; each += 1) wanted.add(each);
    }
  }
  const all = [...wanted].sort((a, b) => a - b);
  const shown = (each) => ({ line: each + 1, text: source.lines[each] });
  const before = all.filter((each) => each < line).map(shown);
  const after = all.filter((each) => each > line).map(shown);
  const leftOut = [];
  all.forEach((each, at) => {
    const previous = all[at - 1];
    if (previous !== undefined && each > previous + 1) leftOut.push({ first_line: previous + 2, last_line: each });
  });
  return {
    ...use,
    ...(before.length === 0 ? {} : { before }),
    ...(after.length === 0 ? {} : { after }),
    ...(leftOut.length === 0 ? {} : { left_out: leftOut }),
  };
}

/** The word a statement's `code` opens with (INCLUDE, DATA, …); `other` for one that opens with no keyword (an assignment, a call). */
function keywordOf(code) {
  let end = 0;
  while (end < code.length && code[end] >= 'A' && code[end] <= 'Z') end += 1;
  const next = code[end];
  const ended = next === undefined || next === ' ' || next === ':' || next === '.';
  return end === 0 || !ended || code.slice(end).trimStart().startsWith('=') ? 'other' : code.slice(0, end);
}

/** Whether `char` can be part of an ABAP name: a letter, a digit, `_`, or the `/` of a namespace. */
function ofName(char) {
  if (char === undefined) return false;
  return char === '_' || char === '/' || (char >= '0' && char <= '9') || char.toLowerCase() !== char.toUpperCase();
}

/** The code of a CDS source's lines, upper case, its comments left out (`//`, `--`, and the block form over lines). */
function codeOfCds(lines) {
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

/** Where `code`, a line without its comment, names `name`, each by its column: the whole word; a literal counts. */
function placesOf(code, name) {
  const places = [];
  for (let at = code.indexOf(name); at !== -1; at = code.indexOf(name, at + 1)) {
    if (!ofName(code[at - 1]) && !ofName(code[at + name.length])) places.push(at);
  }
  return places;
}

/**
 * The lines of `source` that name `target`, each a site: its place, the line
 * as a use, the `keyword` of its statement, and `literal` where the name
 * stands in literals alone — the name in a CALL FUNCTION is the call itself.
 */
function sitesIn(source, read, target) {
  const name = target.object_name.slice(target.object_name.indexOf('|') + 1).toUpperCase();
  const found = [];
  source.code.forEach((code, line) => {
    const places = placesOf(code, name);
    if (places.length === 0) return;
    const statement = source.cds ? undefined : statementAt(source, { line, at: places[0] });
    const opening = statement === undefined ? '' : codeFrom(source.lines, source.read, statement);
    const called = target.object_type === 'FUGR/FF' && opening.startsWith('CALL FUNCTION');
    found.push({
      include: read.address,
      line: line + 1,
      statement: source.lines[line].trim(),
      element: null,
      found_by: 'name',
      use: lineOfUse(source, line, places),
      keyword: source.cds ? 'CDS' : keywordOf(opening),
      literal:
        !source.cds &&
        !called &&
        places.every((at) => source.read[line].literals.some(([from, to]) => from <= at && at < to)),
    });
  });
  return found;
}

/** The key of one source read for one target. */
const readKey = (target, source) => JSON.stringify([targetKey(target), source]);


/** The source one read answers by itself, on `key`. */
async function readAlone(read, key) {
  const answer = await mcp.call(read.tool, read.input, { session: key });
  return answer.isError ? undefined : JSON.parse(textOf(answer)).source;
}

/**
 * The lines that name each target in the sources its users use it in: `{ sites,
 * sources }`, `sites` a map readKey → sites, `sources` a map source → its lines. Each distinct source of the hop is read once, whatever
 * number of usages and targets it has, and searched here. The sources are
 * divided evenly over the keys 0..parallel-1, each key's read together in one
 * request (measured on premise, 2026-12-20, the sources of 283 users: 4 s;
 * SAP's own lines of them: 17 s); then the few no such request takes are read
 * by themselves. A source that is not read leaves no line here: SAP is asked
 * for those.
 */
async function linesByName(pairs) {
  const wanted = new Map();
  for (const { target, user, usages } of pairs) {
    for (const usage of usages) {
      const read = inCode(usage) ? readOf(sourceOf(usage)) : undefined;
      if (read === undefined) {
        if (inCode(usage)) facts.noReader.add(idOfUser(user));
        continue;
      }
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
        const answers = (await readTogether(group, key)) ?? [];
        answers.forEach((answer, at) => {
          if (!answer.isError) texts.set(group[at].source, JSON.parse(textOf(answer)).source);
        });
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
  const sources = new Map();
  for (const [source, { read, targets }] of wanted) {
    facts.sources.add(source);
    const text = texts.get(source);
    if (typeof text !== 'string') continue;
    facts.read.add(source);
    const looked = sourceIn(text, read.cds);
    sources.set(source, looked);
    for (const target of targets.values()) {
      const found = sitesIn(looked, read, target);
      if (found.length > 0) sites.set(readKey(target, source), found);
    }
  }
  return { sites, sources };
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

/** The word that opens a block of code by its name, and the one that ends it. */
const BLOCKS = new Map([
  ['METHOD', 'ENDMETHOD'],
  ['FORM', 'ENDFORM'],
  ['FUNCTION', 'ENDFUNCTION'],
  ['MODULE', 'ENDMODULE'],
]);

/** The words of a line of code, upper case, without the period at their end. */
const wordsOf = (code) =>
  code
    .split(' ')
    .filter((word) => word !== '')
    .map((word) => (word.endsWith('.') ? word.slice(0, -1) : word));

/** The blocks of `source` that implement `element` (a local class's method by its own name), each `{ first, last }` (from 0). */
function blocksOf(source, element) {
  const name = element.trim().split(' ').at(-1).toUpperCase();
  const blocks = [];
  source.code.forEach((code, first) => {
    const [opening, named] = wordsOf(code);
    if (named !== name || !BLOCKS.has(opening)) return;
    const length = source.code.slice(first).findIndex((each) => wordsOf(each)[0] === BLOCKS.get(opening));
    blocks.push({ first, last: length === -1 ? source.code.length - 1 : first + length });
  });
  return blocks;
}

/**
 * The line (from 0) of `source` a snippet of SAP's means. Without an element
 * its number is the source's. With one it counts from the element's own first
 * line (measured: line 19 of a method that starts at 196 is 214), so it is
 * the one line of the element that holds SAP's text at that number, counted
 * from there or from the source's start; undefined where none or both do.
 */
function lineOfSap(source, { line, statement, element }) {
  if (line === null || source === undefined) return undefined;
  const holds = (at) => source.lines[at]?.trim() === statement;
  if (element === null || source.cds) return holds(line - 1) ? line - 1 : undefined;
  const found = new Set();
  for (const { first, last } of blocksOf(source, element)) {
    for (const at of [first + line - 1, line - 1]) if (at >= first && at <= last && holds(at)) found.add(at);
  }
  return found.size === 1 ? [...found][0] : undefined;
}

/**
 * SAP's own line as a site: the source's line where the source was read and
 * holds SAP's text there; else the text SAP gave, its statement's other lines
 * not known. In an element whose place is not proved the number is the
 * element's own, `line_in_element`, and `line` is null.
 */
function siteOfSap(source, said) {
  const at = lineOfSap(source, said);
  if (at !== undefined) {
    const text = source.lines[at];
    return { ...said, line: at + 1, use: lineOfUse(source, at, [text.length - text.trimStart().length]) };
  }
  const own = said.element !== null && said.line !== null && source?.cds !== true;
  const counts = own ? `, and its number, line_in_element, may count from the start of ${said.element}, so its line in the source is not known` : '';
  return {
    ...said,
    ...(own ? { line: null, line_in_element: said.line } : {}),
    use: {
      code: said.statement,
      note: `SAP's line${source === undefined ? ', the source was not read' : ''}: the other lines of its statement are not known${counts}`,
    },
  };
}

/**
 * The lines of every pair of a target and its user, in the pairs' order:
 * `{ sites, absent }`. A site is a line that names the target in the source
 * the usage is in (`found_by: 'name'`); for a usage whose source names it
 * nowhere, or was not read, SAP's own lines (`found_by: 'sap'`). `absent`:
 * why a usage in code has neither.
 */
async function sitesOf(pairs) {
  const { sites: byName, sources } = await linesByName(pairs);
  const sourceKeyOf = (usage) => readOf(sourceOf(usage))?.source ?? '';
  const namedIn = (target, usage) => byName.get(readKey(target, sourceKeyOf(usage)));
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
        const said = { ...placeOfSnippet(snippet.uri), statement: snippet.content.trim(), element: elementOf(snippet.uri), found_by: 'sap' };
        const key = JSON.stringify([snippet.uri.split('start=')[0], said.line, said.statement]);
        if (!sites.has(key)) sites.set(key, siteOfSap(sources.get(sourceKeyOf(usage)), said));
      }
    }
    return { sites: [...sites.values()], absent: [...absent.values()] };
  });
}

/**
 * What the run established, for the answer's evidence: the lists read, the
 * usages SAP counts and its lists hold, the users they name (`noReader`:
 * those in a source no tool reads), the sources the uses are in and those
 * read, and the uses by kind.
 */
const facts = {
  /** The targets whose list was read, by key. */
  listed: [],
  counted: 0,
  held: 0,
  /** The usages of a target in itself: SAP's list names them, they are no use by another object. */
  itself: 0,
  users: new Set(),
  noReader: new Set(),
  sources: new Set(),
  read: new Set(),
  named: 0,
  bySap: 0,
  notInCode: 0,
  literals: 0,
  unbounded: 0,
  keywords: new Map(),
};

/** Counts a site in `facts`. */
function tally(site) {
  if (site.found_by === 'sap') {
    facts.bySap += 1;
    if (site.use.note !== undefined) facts.unbounded += 1;
    return;
  }
  facts.named += 1;
  if (site.literal) facts.literals += 1;
  facts.keywords.set(site.keyword, (facts.keywords.get(site.keyword) ?? 0) + 1);
}

const nodes = new Map();
const edges = [];
/** Each target's uses as rows, by its key, in the order of SAP's list. */
const usesOf = new Map();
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
    in_development: root.outside !== true,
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
        'HandlerSearch',
        { action: 'where_used', objects: group.map(whereUsedItem), detail: 'full' },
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
    if ((query.errors ?? []).length === 0) facts.listed.push(targetKey(target));
    facts.counted += counted;
    facts.held += returned;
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
    for (const [user, usages] of users) {
      if (user === targetKey(target)) facts.itself += usages.length;
      else pairs.push({ target, user: usages[0], usages });
    }
  }
  await readPackages(pairs);
  // Where each user uses each target: no list is read again.
  const found = await sitesOf(pairs);
  const next = new Map();
  const usersAt = new Set();
  pairs.forEach(({ target, user }, at) => {
    const userTarget = asTarget(user);
    const userId = idOfUser(user);
    usersAt.add(userId);
    facts.users.add(userId);
    const within = userInside(user);
    const program = programNamedBy(user);
    if (!nodes.has(userId)) {
      nodes.set(userId, {
        id: userId,
        type: user.object_type,
        name: userTarget?.object_name ?? user.object_name,
        package: user.package ?? null,
        ...(program === undefined ? {} : { program }),
        depth,
        in_development: within,
        boundary: !within,
      });
    }
    // An edge per site; a user with none has one edge without a place. The
    // same as a row: the target's uses, in the order of SAP's list.
    const { sites, absent } = found[at];
    const edge = { target: targetKey(target), user: userId, package: user.package ?? null };
    for (const gap of absent) gaps.push({ target: edge.target, user: userId, ...gap });
    const rows = usesOf.get(edge.target) ?? [];
    usesOf.set(edge.target, rows);
    const using = {
      type: user.object_type,
      ...namedParts(user.object_type, userTarget?.object_name ?? user.object_name),
      package: edge.package,
      ...(packageFrom.has(userId) ? { package_of: packageFrom.get(userId) } : {}),
      ...(program === undefined ? {} : { program }),
      ...(within ? { in_development: true } : {}),
    };
    for (const site of sites) {
      const { include, line, line_in_element, statement, element, found_by } = site;
      const own = line_in_element === undefined ? {} : { line_in_element };
      tally(site);
      const part = include === null ? null : (readOf(include)?.include ?? include);
      const modified = !user.object_type.startsWith('CLAS') && isModified(part, line) ? { in_development: true } : {};
      edges.push({ ...edge, include, line, ...own, statement, element, found_by, ...modified });
      const { code, ...more } = site.use;
      rows.push({ ...using, ...modified, ...(part === user.object_name ? {} : { include: part }), line, ...own, ...(element === null ? {} : { element }), code, ...more });
    }
    if (sites.length === 0) {
      if (absent.length === 0) facts.notInCode += 1;
      edges.push({ ...edge, include: null, line: null, statement: null, element: null, found_by: null });
      rows.push({
        ...using,
        include: null,
        line: null,
        code: null,
        note: absent.length === 0 ? 'not in code: an object of its type holds no ABAP' : absent.map((gap) => gap.message).join('; '),
      });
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

/** How the lines were found, in the graph. */
const LINES_NOTE =
  "the users are SAP's; a line with found_by 'name' names the target in the user's source (a literal too), so an indirect use through a variable is not listed; a line with found_by 'sap' is SAP's own, where the source does not name the target; line is the number in the include, null with line_in_element (SAP's number in the element) where the include's is not known";

const graph = {
  targets: label,
  development: developmentEntry(development),
  nodes: [...nodes.values()],
  lines: LINES_NOTE,
  edges,
  gaps: distinctGaps([...gaps, ...developmentGaps]),
  by_depth: byDepth,
};

// ---- what the run established ------------------------------------------------------

const some = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** The gaps of a use of a target, by code, and a list SAP does not serve; any other of `gaps` is a list not read. */
const USE_GAPS = new Set(['usages_missing', 'user_unresolved', 'lines_failed', 'line_absent', 'package_unknown', 'where_used_unserved']);
const keysOf = (found, key) => [...new Set(found.map((gap) => gap[key]))];
const unlisted = keysOf(gaps.filter((gap) => !USE_GAPS.has(gap.code)), 'target');
const lineless = keysOf(gaps.filter((gap) => gap.code === 'lines_failed' || gap.code === 'line_absent'), 'user');
const unresolved = gaps.filter((gap) => gap.code === 'user_unresolved').length;

/** What the result lacks, each as a phrase that names it. */
function missingOf() {
  const missing = [];
  if (unlisted.length > 0) missing.push(`no where-used list of ${unlisted.join(', ')}`);
  for (const gap of gaps) {
    if (gap.code === 'usages_missing') missing.push(`of ${gap.target} ${gap.message}`);
  }
  if (unresolved > 0) missing.push(`SAP names no object for ${some(unresolved, 'usage')}`);
  const unpacked = keysOf(gaps.filter((gap) => gap.code === 'package_unknown'), 'user');
  if (unpacked.length > 0) missing.push(`no package is known of ${unpacked.join(', ')}`);
  if (lineless.length > 0) missing.push(`a line is missing for the use in ${lineless.join(', ')}`);
  if (developmentGaps.length > 0) {
    missing.push(`${some(distinctGaps(developmentGaps).length, 'read')} of the development failed, so a user may belong to it and not be followed`);
  }
  return missing;
}

/** The evidence: what the run established, in sentences made from its counts, and where its knowledge ends. */
function evidenceOf() {
  const said = [];
  const missing = missingOf();
  if (missing.length > 0) said.push(`Partial: ${missing.join('; ')}.`);
  const users = facts.users.size;
  const hops = byDepth.length;
  if (facts.listed.length === 0) said.push('No where-used list was read.');
  else {
    const lists =
      facts.listed.length === 1
        ? `SAP's where-used list of ${facts.listed[0]} names`
        : `SAP's where-used lists of ${facts.listed.length} objects${hops > 1 ? `, over ${hops} hops,` : ''} name`;
    const whole = facts.counted === facts.held ? ', as many as SAP counts' : '';
    said.push(users === 0 ? `${lists} no user.` : `${lists} ${some(users, 'user')} in ${some(facts.held, 'usage')}${whole}.`);
    if (facts.itself > 0) said.push(`${facts.itself} of SAP's usages ${facts.itself === 1 ? 'is' : 'are'} in the object itself and left out.`);
  }
  const includes = [...nodes.values()].filter((node) => INCLUDE_TYPES.has(node.type) && node.program !== undefined).length;
  if (includes > 0) {
    said.push(`${some(includes, 'user is an include', 'users are includes')}: program is the one main program SAP's list names with each; an include can be part of others too.`);
  }
  const named = [...facts.keywords].sort((a, b) => b[1] - a[1]);
  const kinds =
    named.length === 1 && named[0][0] !== 'other'
      ? `${facts.named === 1 ? '' : 'all '}in ${named[0][0]} ${facts.named === 1 ? 'statement' : 'statements'}`
      : named.map(([word, count]) => `${count} ${word === 'other' ? 'with no keyword, as a call or an assignment' : word}`).join(', ');
  if (facts.sources.size > 0) {
    const all = facts.read.size === facts.sources.size && facts.noReader.size === 0;
    said.push(
      `${all ? 'The active source of every use was read' : 'Active sources of the uses read'}: ${facts.read.size} of ${facts.sources.size}. ${some(facts.named, 'line')} in them ${facts.named === 1 ? 'names' : 'name'} the object used${facts.named === 0 ? '' : ` (${kinds})`}.`,
    );
  }
  if (facts.noReader.size > 0) said.push(`${some(facts.noReader.size, 'user is', 'users are')} in a source no tool reads.`);
  if (facts.bySap > 0) said.push(`${some(facts.bySap, 'line is', 'lines are')} SAP's own, where the source was not read or does not name the object.`);
  if (facts.notInCode > 0) said.push(`${some(facts.notInCode, 'use is', 'uses are')} in an object without code and ${facts.notInCode === 1 ? 'has' : 'have'} no line.`);
  if (facts.named + facts.bySap > 0 && lineless.length === 0) said.push('No user in code is without its line.');
  if (users > 0) {
    const outside = graph.nodes.filter((node) => node.boundary).length;
    if (hops === 1) said.push('Who uses these users was not searched.');
    else if (outside > 0) said.push(`Who uses the ${some(outside, 'user')} outside the development was not searched.`);
  }
  said.push("A use that SAP's list does not hold is not looked for.");
  return said.join(' ');
}

/** The cautions that apply to this result, each with the number of lines it applies to. */
function cautionsOf() {
  const found = [];
  if (facts.literals > 0) {
    found.push(`${facts.literals} of ${some(edges.length, 'use')} ${facts.literals === 1 ? 'names' : 'name'} the object inside a literal only: a dynamic use, or mere text.`);
  }
  if (facts.unbounded > 0) {
    found.push(`${facts.unbounded} of ${some(edges.length, 'use')} ${facts.unbounded === 1 ? 'is a line' : 'are lines'} of SAP's answer alone: the other lines of the statement are not known, and in a method whose source does not show which line it is, line is null and line_in_element SAP's number, which may count from the method's start.`);
  }
  return found;
}

// ---- the uses in pieces --------------------------------------------------------------

const ROWS_NOTE =
  "one row per use, in the order of SAP's list; program is the one main program SAP's list names with a using include, which can be part of others too (a program names itself); include is there where it is not the object itself; package_of names the main program whose package is given, where SAP names none for the include; line is the number in the include, by which a tool reads that line — null with line_in_element, SAP's number in the element, where it is not known; code is the source's line at that number as written, before and after the other lines of its statement (a row without them holds the whole statement in code), left_out the lines between that belong to other parts of a chain, note what is not known of the use";

/** The text of a piece: JSON, each use on a line of its own. */
function pieceOf(head, uses) {
  const opened = JSON.stringify({ ...head, rows: ROWS_NOTE });
  return `${opened.slice(0, -1)},"uses":[\n${uses.map((use) => JSON.stringify(use)).join(',\n')}\n]}`;
}

/** A piece of uses as `storedRecord` divides it: `head` and its uses, written as `pieceOf` writes them. */
const usesRecord = (head, uses) => ({ head, lists: [['uses', uses]], textOf: ({ uses: listed, ...rest }) => pieceOf(rest, listed) });

/** What a list of uses counts: its users and its uses. */
const countsOf = (uses) => ({
  users: new Set(uses.map((use) => JSON.stringify([use.type, use.function_group ?? use.component, use.name]))).size,
  uses: uses.length,
});

/** The pieces to write: each target's uses, and those of each package where its users are in several. */
const pieces = [];
const usedTargets = [...usesOf].map(([key, uses]) => {
  const { type, name, depth } = nodes.get(key);
  const target = { type, ...namedParts(type, name) };
  const whole = { text: pieceOf({ target }, uses), record: usesRecord({ target }, uses), description: `${key} / uses: each with its line of code` };
  pieces.push(whole);
  const byPackage = new Map();
  for (const use of uses) {
    if (!byPackage.has(use.package)) byPackage.set(use.package, []);
    byPackage.get(use.package).push(use);
  }
  const packages =
    byPackage.size === 1
      ? []
      : [...byPackage].map(([name, part]) => {
          const piece = { text: pieceOf({ target, package: name }, part), record: usesRecord({ target, package: name }, part), description: `${key} / uses in package ${name ?? 'not known'}: each with its line of code` };
          pieces.push(piece);
          return { package: name, ...countsOf(part), piece };
        });
  return { key, ...target, hop: depth + 1, ...countsOf(uses), whole, packages };
});

const gapsPiece =
  graph.gaps.length === 0
    ? undefined
    : { text: JSON.stringify({ targets: label, gaps: graph.gaps }), record: { head: { targets: label }, lists: [['gaps', graph.gaps]] }, description: `${label} / gaps of the where-used: what is missing and why` };
const graphPiece = { text: JSON.stringify(graph), description: `${label} / reverse dependency graph` };
pieces.push(...(gapsPiece === undefined ? [] : [gapsPiece]));

/** The gaps of the record not stored whole, and of each piece the store refused alone. */
const notStored = [];
/** Writes a piece on `key` — whole, else in pieces (`storedRecord`) — and keeps its URI in it. */
async function write(piece, key) {
  const saved = await storedRecord({ ...piece.record, text: piece.text, description: piece.description, key });
  piece.uri = saved.uri;
  notStored.push(...saved.gaps);
}
await inLanes(pieces, write);
// The record whole, or, where the store refuses it, in parts: the record
// without its edges first, then its edges in parts the store takes; where
// it refuses that too, the record without its nodes, its gaps and its
// edges, then each of those lists in parts.
const savedGraph = await storedAs(graphPiece.text, graphPiece.description, 0);
graphPiece.uri = savedGraph.uri;
if (savedGraph.refused !== undefined) notStored.unshift(notStoredGap('reverse dependency graph', savedGraph.refused, 'its parts, read in order,'));
let graphParts;
if (savedGraph.refused !== undefined) {
  const { edges: _edges, ...head } = graph;
  const headPart = await storedAs(JSON.stringify(head), `${label} / reverse dependency graph without its uses`, 0);
  const lists = [['edges', graph.edges]];
  graphParts = headPart.uri === undefined ? [] : [headPart.uri];
  if (headPart.uri === undefined) {
    const { nodes: graphNodes, gaps: graphGaps, ...rest } = head;
    const restPart = await storedAs(JSON.stringify(rest), `${label} / reverse dependency graph without its nodes, gaps and uses`, 0);
    if (restPart.uri === undefined) notStored.push(pieceGap(`${label} / reverse dependency graph without its nodes, gaps and uses`, restPart.refused));
    else graphParts.push(restPart.uri);
    lists.unshift(['nodes', graphNodes], ['gaps', graphGaps]);
  }
  for (const [name, items] of lists) {
    if (items.length === 0) continue;
    const pieces = await storedPieces({ head: { targets: label }, name, items, description: `${label} / reverse dependency graph`, words: name === 'edges' ? 'uses' : name, key: 0 });
    graphParts.push(...pieces.uris);
    notStored.push(...pieces.gaps);
  }
}
/** Where the record is read: its URI, else the first of its parts. */
const recordUri = graphPiece.uri ?? graphParts[0];

const single = usedTargets.length === 1 ? usedTargets[0] : undefined;
let overview;
if (usedTargets.length > 1 || usedTargets.some((target) => target.packages.length > 0)) {
  const unused = facts.listed.filter((key) => !usesOf.has(key));
  const used = usedTargets.map(({ key: _key, whole, packages, ...target }) => ({
    ...target,
    uri: whole.uri,
    characters: whole.text.length,
    ...(packages.length === 0 ? {} : { packages: packages.map(({ piece, ...each }) => ({ ...each, uri: piece.uri, characters: piece.text.length })) }),
  }));
  const named = unused.length === 0 ? {} : { no_user_named: unused };
  overview = {
    text: JSON.stringify({ targets: label, used, ...named }),
    record: { head: { targets: label, ...named }, lists: [['used', used]] },
    description: `${label} / uses overview: each object with the URI of its uses, whole and by package`,
  };
  await write(overview, 0);
}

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
const userCount = new Set(edges.map((edge) => edge.user)).size;
const sized = (text) => `; ${text.length} characters`;
const steps = [];
if (overview !== undefined) {
  steps.push({
    uri: overview.uri,
    holds: `${
      single === undefined
        ? `the overview: ${some(usedTargets.length, 'object')} with users, each with its counts and the URI of its uses — one row per use with its line of code —, whole and by the users' package, each with its size in characters`
        : `the overview: the uses by the users' package, ${some(single.packages.length, 'package')}, each with its counts, the URI of its rows and their size in characters`
    }${sized(overview.text)}`,
    for: single === undefined ? 'which object is used how often: read it first, then the uses of the one object, or of one package of its users, that you need' : 'which package uses it how often: read it first, then the rows of the one package you need',
  });
}
if (single !== undefined) {
  steps.push({
    uri: single.whole.uri,
    holds: `${single.uses === 1 ? 'the 1 use' : `all ${single.uses} uses`} of ${single.key}, one row each: the using object's type, name and package, the main program SAP's list names with a using include, the line number, the code of that line and the lines that complete its statement${sized(single.whole.text)}`,
    for:
      overview === undefined
        ? `the whole list of uses with their lines of code, in SAP's order, ready for a table: this one read holds it all, nothing has to be read from SAP again`
        : `the whole list in SAP's order: the source for a script, or for a table a script makes from it; to read, take one package from the overview`,
  });
}
if (gapsPiece !== undefined) {
  steps.push({ uri: gapsPiece.uri, holds: `the ${some(graph.gaps.length, 'gap')}: what is missing and why`, for: 'what is missing from the uses, and why' });
}
const recordHolds = `the whole record for a script, not for reading: ${some(roots.length, 'target')}, ${some(userCount, 'user')}, ${some(edges.length, 'use')} as nodes and edges${sized(graphPiece.text)}${graphParts === undefined ? '' : `, in ${graphParts.length} parts, read in order: this one without the uses, the next with the uses`}`;
const cautions = cautionsOf();
const unread = unreadInAnswer(graph.gaps);
return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    evidence: evidenceOf(),
    ...(cautions.length === 0 ? {} : { cautions }),
    ...(single === undefined ? {} : { uses_uri: single.whole.uri }),
    ...(overview === undefined ? {} : { overview_uri: overview.uri }),
    ...(gapsPiece === undefined ? {} : { gaps_uri: gapsPiece.uri }),
    ...(graphParts === undefined ? { graph_uri: graphPiece.uri } : { graph_parts: graphParts }),
    ...(notStored.length === 0 ? {} : { not_stored: notStored }),
    targets: roots.length,
    users: userCount,
    edges: edges.length,
    gaps: graph.gaps.length,
    boundary: graph.nodes.filter((node) => node.boundary).length,
    routes: args.index === undefined && args.development === undefined ? ['adt'] : ['adt', 'library'],
    resources: [...steps.map(({ uri, holds }) => ({ uri, holds })), { uri: recordUri, holds: recordHolds }],
    next:
      steps.length === 0
        ? [{ read: recordUri, for: 'the record of the search: the objects asked for; no use was found' }]
        : steps.map((step) => ({ read: step.uri, for: step.for })),
  },
  data: { uses: usedTargets.map(({ key }) => ({ target: key, uses: usesOf.get(key) })) },
};

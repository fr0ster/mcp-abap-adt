/**
 * @script corpus
 * @description Reads ABAP code unit by unit — from a root object, a package, a
 * transport, a list of objects or a development; stores it in session resources
 * and returns the URIs of the index, its overview and the dynamic-call
 * candidates.
 * @input {
 *   "type": "object",
 *   "description": "Reads the ABAP code of a package, of a list of objects, or of everything a root object reaches by its static references, unit by unit into resources: the code of each method (a local class's too), event block, FORM, dialog module and function module, the code outside them (declarations, a class definition, a selection screen, macros) as one unit per source, the source code plug-ins hooked into it each as a unit of its own, a resource per object with its outline and the list of its units, the dynamic-call candidates, and an index of the objects. With root the walk stays inside the development to the full closure and goes exactly one step outside it: an object outside is read as its outline alone (its elements and the signatures its outline gives — what an edge to it needs), marked a boundary, and what it uses stays unfollowed. The root's logical database belongs to the root: read whole with it, its own calls followed one step, while it stays outside the development (in_development false). An object is inside the development when its package is in the package hierarchy, or when it is in one of the development's transport requests and in its namespace (an object a request merely locks stays out). Each object is read once; one that fails to read is a gap and the walk goes on. A call whose target sits in a variable stays a dynamic-call candidate, unfollowed. An INCLUDE is read with its main program. The names of one hop are resolved together (core: one DescribeByList; compact: one search per name, sent together in batches). What a development changes in standard SAP is part of it where the development is given (development, or a root with development, packages, transports or namespace); with a root alone the development, worked out from the root, bounds the walk, and only its changes to an object the walk read (or an enhancement whose target stays unknown) are part of it, the others listed in the index as changes_elsewhere. The standard object stays outside: in_development is false for the object, true for the modification; with transport, package or objects the scope is the objects alone, modifications unsought. A modification: each standard include or program of the development's requests is read once, and each block the Modification Assistant marked with a request that counts — in the system, and the development's, as development checks it (a development URI's blocks and checks are reused, a source read again only where development failed to read it) — is a development unit, <TYPE> <OBJECT> / modification <line>: <KIND> <request>; the rest of the object stays one step outside. In a source the corpus reads whole its lines stay in the units that hold them. A function module's own include (L<group>Unn) is read as the module: a block marked there stays in the unit of the one module of that group whose code has its lines at its line numbers; where several or zero have them, the block is a unit of its own. A source marked only by another development's requests is listed outside as foreign-modification, its code unread; a mark of a request absent from the system is dropped. A standard object with zero counted blocks — an unmarked change, a note's correction, a function module or method (their marks stay unread) — is counted in dropped_requests, one entry per request, outside the gaps. An enhancement implementation of the development's requests or package hierarchy: a source code plugin (HOOK_IMPL) is read through the objects it hooks — those read whole and those one step outside —, else by its name (GetEnhancementImpl; on compact HandlerRead ENHANCEMENT_IMPLEMENTATION), each a development unit ENHO <NAME> / enhancement <NAME>: full code, linked to the object it hooks where known (one that hooks several places is listed once for each, equal code kept once with the first, each different code a part of its own, enhancement <NAME> (2)); one the hooked object's read leaves without a source is read by its name, and one every read leaves unanswered is listed unread, a gap. A BAdI implementation (BADI_IMPL) is listed, linked to its enhancement spot, with implementation, its implementing classes, each read whole as an object of the development (its metadata names them; where SAP refused it, a gap). SAP's package list files every kind as a class enhancement, so the search names the kind of each; a class enhancement, or a kind ADT reads by other means, is listed unread, the gap enhancement_unread. In every mode the source code plug-ins hooked into the code read whole are read, whoever owns them, listed by main source (or class) for all objects in one call; those hooked into its includes stay unread — SAP parses the whole program for the list of each include —: one gap include_enhancements_unread of the object, includes how many it has; one of the development's own is read by its name all the same. Each is a unit of its own (level enhancement), apart from its host's code, with enhancement, its name; in_development, true, false, or null where the reads leave it open; and hooks, the places it stands in: { object, include, line, option, mode, replacing } — a place SAP left untold has null in the last four, one told without its position null in line; both are the gap enhancement_places_unread. A host whose list SAP refused is the gap enhancements_unread. Each object's outline and all its units of code are read in one call — an include, the outline and the place of a unit are asked once, an object's includes together —: every method implementation (a local class's too), event block, FORM, dialog module and function module, whole. Readable elements of other kinds (a class's definition and sections, a macro) stay outside the units: not_units counts them by kind. An event block that holds an INCLUDE is read across it, piece by piece. The code outside those units is kept too, so every line of a source read is in one unit: the sources of an object are its own (a program's main source, a function group's main program, a class, an interface), every include a program or a function group names — whoever owns it, a logical database's and a standard one among them —, and the four local includes of a class; what the methods, events, FORMs, modules and functions leave of a source is one unit of level declarations, its segments the lines in that source (the REPORT statement, global declarations, a selection screen, macros, code before the first event, a class definition with its sections, an interface's whole text); the include …TOP comes first, the others after the units. An include several programs share is read once; a function module's include (L<group>Unn) is the module's own unit, read once (module_includes). A program's logical database comes from its metadata. Where a read fails — one of its units too — or the outline names a part SAP refused, that is a gap of the object and the rest is kept, its outline and declarations above all; an object whose outline fails is a gap, and the other objects are read. What one request can carry goes to SAP together (a read envelope; on compact a batch), divided evenly over the run's parallel calls: the modified sources and, with more objects than parallel calls, their sources and metadata; on compact also the requests and the searches. With fewer objects each is read on a parallel call of its own, its sources in one request; an object of many sources — at least twice as many as the run has parallel calls — is read after the others, its sources divided over as many parallel calls as get that many reads each, the sources of all such objects together, and it writes the code of its units over the parallel calls too. A request SAP refuses whole is read one by one; a read SAP refused by itself is asked once. The enhancements of all the hooked objects are one call; on compact their places are one read for each host that has some.",
 *   "properties": {
 *     "package": {"type": "string", "description": "With package: the package whose objects are read (the mode: give package, objects, transport, root or development)."},
 *     "objects": {"type": "array", "items": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}}, "required": ["type", "name"]}, "description": "With objects: the objects to read, each { type, name }: type CLAS, INTF, PROG or FUGR (or CLAS/OC, INTF/OI, PROG/P, FUGR/F); one given twice is one."},
 *     "transport": {"type": "string", "description": "With transport: a transport request (or task): its objects are the corpus — one development. An entry for a part of a class (a method, a section) reads the class; one for a function module, its function group; an entry of another kind is named among the objects left unread."},
 *     "root": {"type": "object", "properties": {"type": {"type": "string"}, "name": {"type": "string"}}, "required": ["type", "name"], "description": "With root: the object to start from, { type, name } (CLAS, INTF, PROG, FUGR, or FUNC for a function module): the corpus reads it whole with what belongs to it (its includes, a report's logical database), then what its code calls and uses by name (a function module's function group, the program of PERFORM … IN PROGRAM, the program of SUBMIT, classes, interfaces), hop by hop to the full closure inside the development; an object outside it is read one step, its outline alone, and left unfollowed. A standard root (an SAP report or class, outside every namespace) has a development only where packages, namespace or development give one, as SAP's packages are SAP's own (a standard package such as a report's can hold hundreds of objects that call each other): the walk reads the root and its logical database whole, and what the root calls — function groups, classes, programs, its own package's included — whole too (called, outside the development), each left unfollowed; what the logical database calls is one step outside, as outlines. A report and its includes, its logical database, and the code of what it calls: what explaining the report needs."},
 *     "development": {"type": "string", "dataKind": "development", "description": "With development: the URI of a development (development.js's development_uri; a corpus index is refused, as it keeps neither the members nor the request entries). It is the development as it was when development.js ran. Alone: its own objects of code are the corpus, with its modifications and enhancements. With root: the development the walk stays in — or a scope (packages, transports, namespace) in its place, computed here as development.js computes it. An object is inside when its package is in the hierarchy, or when it is in one of the requests and in the namespace."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "With root and a scope: the development's packages, each with its subpackages (default the root's main package; empty for a standard root)."},
 *     "transports": {"type": "array", "items": {"type": "string"}, "description": "With root and a scope: the development's transport requests (default those in the root's version history)."},
 *     "namespace": {"type": "string", "description": "With root and a scope: the development's namespace (default the root's: /NS/, Z or Y; empty for standard)."},
 *     "depth": {"type": "integer", "description": "With root: at most this many hops of references (0 reads the root alone); absent, the walk goes on inside the development until it finds no new object (for a standard root: the root, its logical database and what the root calls, and what the logical database calls as outlines)."},
 *     "subpackages": {"type": "boolean", "description": "With package: read its subpackages' objects too (default false)."},
 *     "name": {"type": "string", "description": "The corpus's name, which starts the description of its index, candidates and graphs (default <TYPE> <root> and what it reaches, TRANSPORT <request>, DEVC <package>, or the first object)."}
 *   },
 *   "anyOf": [{"required": ["package"]}, {"required": ["objects"]}, {"required": ["transport"]}, {"required": ["root"]}, {"required": ["development"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. data: { objects }, the overview's: each object with its role, its URI and what it holds. summary: unread, only where something is missing: { what, why } each, what naming all it concerns, one entry a kind; then what follows. The URIs of the corpus index, of its overview and of the dynamic-call candidates, and counts (written: the resources the index lists). The overview is small: each object by role (root, logical database, own, function group / class / interface / program called or outside, modification, enhancement) with the URI of its own resource — its outline and units, each unit with the URI of its full code (each line behind its number in its include, `196: code`, after a line `## <INCLUDE>`), and how many readable elements of other kinds it has, which are no units — and the includes its units are read from; read it first, then one object's resource. The index is the whole record: each object with its package, hop from the root and units, modifications of a standard object (the development's: its blocks, each with the units that hold it), with root also the development and by_depth (objects and units read at each hop). resources lists the three with a line saying what each holds, and next the steps that read on — the overview and the root's resource to read, excerpt, the graphs and where-used with their arguments ready. What it read, object by object and hop by hop, is in the overview and the index. It writes: <TYPE> <OBJECT> / <level> <PART>: full code for each unit, level one of method, event, form, module, function, declarations, enhancement (a method of a local class is <CLASS>=><METHOD>; a repeated event block <EVENT> (<n>)), the unit's lines as SAP holds them, each behind its number in its include, a line ## <INCLUDE> before the first line of each include (a class's local part as <CLASS> (testclasses)) — the number and the include are what a tool reads that line by; …: incomplete code for an event block read across an INCLUDE SAP left unanswered, the gap in the index. <TYPE> <OBJECT> / object <OBJECT>: outline and units for each object: its elements, the declarations the outline gives, and its units — each with its URI and description, level, part, whether it is complete and its segments (each piece's include and lines) —, sources (each source read with its count of lines), module_includes and not_units. <corpus> / dynamic call candidates: { corpus, candidates }, each candidate the unit, the line in the unit and in its include, the statement and its kind — CALL FUNCTION <var>, CALL METHOD (…), PERFORM (…) IN PROGRAM, SUBMIT (…), CREATE OBJECT … TYPE (…): a call whose target is known at run time alone. <TYPE> <OBJECT> / object <OBJECT>: outline, outside the development for each boundary object (with root): its elements and declarations. The overview { corpus, index_uri, candidates_uri, roles, objects }, each object { role, object, uri, holds, includes? }: role one of root, logical database, own, function group called, class called, interface called, program called (read whole with a standard root), function group outside, class outside, interface outside, program outside (outlines), object (outside root mode), modification, foreign-modification, enhancement, foreign-enhancement (a plug-in of others in code read whole); includes the includes its units are read from (a function group's main program as SAPL<group>). The index lists each object's resource with its URI and description, its count of units, its package, its hop from the root (0 outside root mode), in_development and boundary — the scope and the edge of the development at a glance —, with root the development (its packages, namespace, requests and the objects they carry), a program's logical_database (with logical_database_program and the reference that reached it), the names every search missed (not_followed), by_depth, the candidates' URI, the objects left unread (a table, an include, …), the modifications and enhancements as kind modification | foreign-modification | enhancement with changes (the object they change, or the spot), markers (the marks' counts), dropped_requests, with a root alone changes_elsewhere (the development's changes to objects the walk left unread: { object_type, object_name, kind, changes?, modifications? }), and the gaps: a unit, or an INCLUDE of one, SAP left unanswered, with SAP's error; a part of an outline, an object, a package, a node of a package or an entry of a request left unread; package_lookup_failed, an object whose package lookup failed, so whether the development holds it stays open; the gaps of the development it was given. modifications, in the index and in the resource, lists every block: { kind, request, first_line, last_line, held_by }, held_by the units that hold it with their URIs and lines. Every resource the corpus wrote is reached from the index: the objects' resources name their units.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "index_uri": {"type": "string"},
 *         "overview_uri": {"type": "string"},
 *         "candidates_uri": {"type": "string"},
 *         "objects": {"type": "integer"},
 *         "units": {"type": "integer"},
 *         "written": {"type": "integer"},
 *         "candidates": {"type": "integer"},
 *         "gaps": {"type": "integer"},
 *         "objects_unread": {"type": "integer", "description": "How many objects of the scope hold no code this reads (a table, a view …); the index names each."},
 *         "routes": {"type": "array", "items": {"enum": ["adt", "library"]}},
 *         "resources": {"type": "array"},
 *         "next": {"type": "array"}
 *       },
 *       "required": ["index_uri", "overview_uri", "candidates_uri", "objects", "units", "written", "candidates", "gaps", "objects_unread", "routes", "resources", "next"]
 *     },
 *     "data": {"type": "object", "properties": {"objects": {"type": "array"}}, "required": ["objects"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads the ABAP code of a root and what it reaches, a package, a transport, objects or a development, unit by unit into resources.
 * @calls GetPackageContents
 * @calls GetObjectOutline
 * @calls GetProgram
 * @calls GetInclude
 * @calls GetFunctionGroup
 * @calls GetClass
 * @calls GetInterface
 * @calls GetLocalDefinitions
 * @calls GetLocalTypes
 * @calls GetLocalMacros
 * @calls GetLocalTestClass
 * @calls ReadTransportObjects
 * @calls GetTransport
 * @calls DescribeByList
 * @calls GetPackage
 * @calls GetObjectVersions
 * @calls GetEnhancements
 * @calls GetEnhancementImpl
 * @calls ReadResource
 * @calls WriteResource
 * @calls [CreateReadEnvelope]
 * @calls [ExecuteReadEnvelope]
 * @stores corpus-index
 * @route adt
 * @route library
 * @set core
 * @group analysis
 */

/** The analysis library, whose scripts an answer names as next steps. */
const LIBRARY = 'mcp-abap://library/analysis/';

/** The session keys the script uses: 0 .. mcp.parallelCalls - 1, the run's bound. */
const parallel = mcp.parallelCalls;
const scopes = [args.package, args.objects, args.root, args.transport].filter((given) => given !== undefined);
if (scopes.length > 1 || (scopes.length === 0 && args.development === undefined)) {
  throw new Error('give package, objects, root, transport or development, one of them');
}
if (args.development !== undefined && scopes.length === 1 && args.root === undefined) {
  throw new Error('development goes alone, or with root');
}
/** With root: the hops to follow; undefined, every hop until no new object is found. */
const depthLimit = args.depth;
if (depthLimit !== undefined && (!Number.isInteger(depthLimit) || depthLimit < 0)) {
  throw new Error('depth must be a whole number of at least 0');
}

/** The object types read, by their main type and by their ADT code. */
const READ_TYPES = {
  CLAS: 'CLAS/OC',
  INTF: 'INTF/OI',
  PROG: 'PROG/P',
  FUGR: 'FUGR/F',
};
const READ_CODES = new Set(Object.values(READ_TYPES));
/** A transport's LIMU entries that are parts of a class: the class is read. */
const CLASS_PARTS = new Set(['METH', 'CPUB', 'CPRO', 'CPRI', 'CLSD', 'CINC', 'CDEF', 'CLAS']);

/** A function group's TOP include: L<group>TOP, its namespace kept. */
function topOfGroup(group) {
  const cut = group.lastIndexOf('/') + 1;
  return `${group.slice(0, cut)}L${group.slice(cut)}TOP`;
}

/**
 * The units of code, by the part of their outline element's type after the
 * slash: a method of a global class (OM), of a local class in a program or
 * a function group (PLM) or in a class (OLD); an event block; a FORM; a
 * dialog module; a function module. A readable element of any other kind is no
 * unit: the object's resource counts them (`not_units`).
 */
const LEVELS = {
  OM: 'method',
  PLM: 'method',
  OLD: 'method',
  PE: 'event',
  PU: 'form',
  PM: 'module',
  FF: 'function',
};
const levelOf = (type) => LEVELS[type.slice(type.indexOf('/') + 1)];
/** The element types of an object's units, as its outline names them. */
const unitTypesOf = (object) => Object.keys(LEVELS).map((kind) => `${object.type.slice(0, 4)}/${kind}`);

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

const written = [];

/** Writes `text` as a resource described `description`: its URI. */
async function write(text, description, mimeType, key) {
  const saved = await call(
    'WriteResource',
    { kind: 'transfer', text, description, mime_type: mimeType },
    key,
  );
  written.push({ uri: saved.uri, description });
  return saved.uri;
}

/**
 * Writes `items` ({ text, description, mimeType } each) over `keys`, one at a
 * time on each: their URIs, in order. A refused write ends it, no write
 * begun after it.
 */
async function writeAll(items, keys) {
  const uris = new Array(items.length);
  let next = 0;
  let failure;
  const lane = async (key) => {
    while (next < items.length && failure === undefined) {
      const at = next;
      next += 1;
      const { text, description, mimeType } = items[at];
      try {
        uris[at] = await write(text, description, mimeType, key);
      } catch (error) {
        failure ??= { error };
      }
    }
  };
  await Promise.all(keys.slice(0, Math.max(1, Math.min(keys.length, items.length))).map(lane));
  if (failure !== undefined) throw failure.error;
  return uris;
}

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

/** The answers of `reads` on `key`, in order: together in one request; by themselves where there is one, and those whose request was refused whole. */
async function readOn(reads, key) {
  const answers = (reads.length > 1 ? await readTogether(reads, key) : undefined) ?? reads.map(() => undefined);
  for (const [at, { tool, input }] of reads.entries()) {
    answers[at] ??= await mcp.call(tool, input, { session: key });
  }
  return answers;
}

/**
 * The answers of `reads` ({ tool, input }), in order. They are divided evenly
 * over the keys 0..keys-1 (every key without it), each key's read as `readOn`
 * does. Called only where no other work of the run holds a key.
 */
async function readMany(reads, keys = parallel) {
  const groups = balancedGroups(reads, Math.min(keys, reads.length));
  return (await inLanes(groups, readOn)).flat();
}

/** What a read of `tool` answered: { read }, its data, or { failed }, why it has none. */
function settled(tool, answer, dataIn = dataOf) {
  try {
    return { read: dataIn(tool, answer) };
  } catch (error) {
    return { failed: String(error?.message ?? error) };
  }
}

// ---- the dynamic calls -------------------------------------------------------

/** The statements that signal a call whose target is known only at run time. */
const DYNAMIC = [
  ['CALL FUNCTION <var>', /^CALL\s+FUNCTION\s+[^'`\s]/i],
  ['CALL METHOD (…)', /^CALL\s+METHOD\s+(\(|[^\s(]*[-=]>\s*\()/i],
  ['PERFORM (…) IN PROGRAM', /^PERFORM\s+(\(|\S+\s+IN\s+PROGRAM\s+\()/i],
  ['SUBMIT (…)', /^SUBMIT\s+\(/i],
  ['CREATE OBJECT … TYPE (…)', /^CREATE\s+OBJECT\s+\S+\s+TYPE\s+\(/i],
];

/** The kind of dynamic call `text` (a statement as written) makes, or undefined: the one regex of the library. */
function dynamicKind(text) {
  for (const [kind, pattern] of DYNAMIC) {
    if (pattern.test(text)) return kind;
  }
  return undefined;
}

// ---- ABAP statements, read by plain code -------------------------------

const WORD_CHARS = new Set('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$%~!');
const isWordChar = (c) => WORD_CHARS.has(c);

/** The end of the string template opened at `start` (`|…|`, with `{ }` inside). */
function templateEnd(code, start) {
  let at = start + 1;
  let depth = 0;
  while (at < code.length) {
    const c = code[at];
    if (depth === 0) {
      if (c === '\\') at += 2;
      else if (c === '|') return at + 1;
      else {
        if (c === '{') depth += 1;
        at += 1;
      }
      continue;
    }
    if (c === '}') depth -= 1;
    else if (c === '{') depth += 1;
    else if (c === '|') {
      at = templateEnd(code, at);
      continue;
    } else if (c === "'" || c === '`') {
      at += 1;
      while (at < code.length && code[at] !== c) at += 1;
    }
    at += 1;
  }
  return code.length;
}

/** The ranges of the expressions a string template embeds (`{ … }`), from `start` to `end`. */
function embeddedRanges(code, start, end) {
  const ranges = [];
  let at = start + 1;
  while (at < end - 1) {
    const c = code[at];
    if (c === '\\') {
      at += 2;
    } else if (c === '{') {
      let depth = 1;
      let to = at + 1;
      while (to < end && depth > 0) {
        const d = code[to];
        if (d === '{') depth += 1;
        else if (d === '}') depth -= 1;
        else if (d === '|') {
          to = templateEnd(code, to);
          continue;
        } else if (d === "'" || d === '`') {
          to += 1;
          while (to < end && code[to] !== d) to += 1;
        }
        if (depth > 0) to += 1;
      }
      ranges.push([at + 1, to]);
      at = to + 1;
    } else {
      at += 1;
    }
  }
  return ranges;
}

/**
 * The word that ends the code after the statement `tokens` where that code is
 * no ABAP: native SQL, and the body of a method written in the language of
 * the database; undefined for any other statement.
 */
function foreignEnd(tokens) {
  const is = (at, v) => tokens[at]?.word === true && tokens[at].v === v;
  if (is(0, 'EXEC') && is(1, 'SQL')) return 'ENDEXEC';
  return is(0, 'METHOD') && tokens.some((_token, at) => is(at, 'BY') && is(at + 1, 'DATABASE')) ? 'ENDMETHOD' : undefined;
}

/**
 * Where the code from `at` on that is no ABAP ends: at the first line that
 * opens with the word `closer` outside a comment, a literal or a quoted name
 * of that code, or where it closes the line `at` is in; the end of `code`
 * without one.
 */
function foreignUpTo(code, at, closer) {
  const own = code.indexOf('\n', at);
  const rest = code.slice(at, own === -1 ? code.length : own).trimEnd();
  if (rest.toUpperCase().endsWith(`${closer}.`)) return at + rest.length - closer.length - 1;
  if (own === -1) return code.length;
  /** Where the text from `from` on runs until the first `end` (with it): the end of `code` without one. */
  const past = (from, end) => {
    const found = code.indexOf(end, from);
    return found === -1 ? code.length : found + end.length;
  };
  // From the next line on: a line opening with `closer` ends it, outside a
  // comment (`--` to the line's end, `/* … */`), a literal or a quoted name
  // (a doubled quote stays inside).
  let lineStart = true;
  let to = own + 1;
  while (to < code.length) {
    const c = code[to];
    if (c === '\n') {
      lineStart = true;
      to += 1;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      to += 1;
      continue;
    }
    if (lineStart) {
      const after = to + closer.length;
      if (code.slice(to, after).toUpperCase() === closer && !isWordChar(code[after] ?? '')) return to;
    }
    lineStart = false;
    if (c === '-' && code[to + 1] === '-') to = past(to, '\n') - 1;
    else if (c === '/' && code[to + 1] === '*') to = past(to + 2, '*/');
    else if (c === "'" || c === '"') {
      to += 1;
      while (to < code.length && (code[to] !== c || code[to + 1] === c)) to += code[to] === c ? 2 : 1;
      to += 1;
    } else to += 1;
  }
  return code.length;
}

/**
 * The tokens of `code`, whose first line is `firstLine`: each { v (the
 * upper-case value), raw, line, glued (no space before it), word?,
 * literal?, embedded? }; a period is a token `.`. Comments are dropped; a
 * string template is one literal, followed by the tokens of the expressions
 * it embeds, each marked embedded. Code that is no ABAP (`foreignEnd`) gives
 * none: the statement that ends it comes next.
 */
function tokensOf(code, firstLine) {
  const out = [];
  let at = 0;
  let line = firstLine;
  let lineStart = 0;
  let spaced = true;
  /** Where the tokens of the statement now read begin. */
  let opened = 0;
  const push = (token) => {
    token.glued = !spaced;
    out.push(token);
    spaced = false;
  };
  const linesIn = (from, to) => {
    let count = 0;
    for (let i = from; i < to; i += 1) if (code[i] === '\n') count += 1;
    return count;
  };
  while (at < code.length) {
    const c = code[at];
    if (c === '\n') {
      line += 1;
      at += 1;
      lineStart = at;
      spaced = true;
    } else if (c <= ' ') {
      at += 1;
      spaced = true;
    } else if (c === '"' || (c === '*' && at === lineStart)) {
      const end = code.indexOf('\n', at);
      at = end === -1 ? code.length : end;
      spaced = true;
    } else if (c === "'" || c === '`') {
      let to = at + 1;
      let value = '';
      while (to < code.length) {
        if (code[to] === c) {
          if (code[to + 1] !== c) break;
          to += 1;
        }
        value += code[to];
        to += 1;
      }
      push({ v: value, raw: code.slice(at, to + 1), line, literal: true });
      line += linesIn(at, to);
      at = to + 1;
    } else if (c === '|') {
      const to = templateEnd(code, at);
      push({ v: '', raw: code.slice(at, to), line, literal: true });
      for (const [from, end] of embeddedRanges(code, at, to)) {
        for (const token of tokensOf(code.slice(from, end), line + linesIn(at, from))) {
          out.push({ ...token, embedded: true });
        }
      }
      line += linesIn(at, to);
      at = to;
      spaced = true;
    } else if (isWordChar(c) || (c === '/' && isWordChar(code[at + 1] ?? ''))) {
      let to = at + 1;
      while (to < code.length) {
        const d = code[to];
        if (isWordChar(d) || d === '/') to += 1;
        else if (d === '-' && isWordChar(code[to + 1] ?? '')) to += 1;
        else break;
      }
      const raw = code.slice(at, to);
      push({ v: raw.toUpperCase(), raw, line, word: true });
      at = to;
    } else if ((c === '=' || c === '-') && code[at + 1] === '>') {
      push({ v: `${c}>`, raw: `${c}>`, line });
      at += 2;
    } else {
      push({ v: c, raw: c, line });
      at += 1;
      if (c !== '.') continue;
      const closer = foreignEnd(out.slice(opened));
      opened = out.length;
      if (closer === undefined) continue;
      const to = foreignUpTo(code, at, closer);
      line += linesIn(at, to);
      at = to;
      spaced = true;
    }
  }
  return out;
}

/**
 * A statement of `tokens`: its tokens and the line of its first token.
 */
function statementOf(tokens) {
  return { tokens, line: tokens[0].line };
}

/** The text of the statement `tokens` as written: a template's expressions once, inside the template. */
function writtenAs(tokens) {
  return tokens
    .filter((token) => !token.embedded)
    .map((token, i) => (i === 0 || token.glued ? '' : ' ') + token.raw)
    .join('');
}

/**
 * The statements of `code`, one per period; a chain (`A: b, c.`) gives one
 * statement per member, each the prefix and the member (`A b`, `A c`), on
 * the member's line.
 */
function statementsOf(code) {
  const statements = [];
  let tokens = [];
  const end = () => {
    if (tokens.length === 0) return;
    const colon = tokens.findIndex((token) => !token.literal && token.v === ':');
    if (colon === -1) {
      statements.push(statementOf(tokens));
    } else {
      const prefix = tokens.slice(0, colon);
      let member = [];
      let depth = 0;
      const close = () => {
        if (member.length > 0) {
          const [first, ...rest] = member;
          statements.push({
            ...statementOf([...prefix, { ...first, glued: false }, ...rest]),
            line: first.line,
          });
        }
        member = [];
      };
      for (const token of tokens.slice(colon + 1)) {
        if (!token.literal && token.v === '(') depth += 1;
        if (!token.literal && token.v === ')') depth -= 1;
        if (depth === 0 && !token.literal && token.v === ',') close();
        else member.push(token);
      }
      close();
    }
    tokens = [];
  };
  for (const token of tokensOf(code, 1)) {
    if (!token.literal && !token.word && token.v === '.') end();
    else tokens.push(token);
  }
  end();
  return statements;
}

/** The upper-case word at `at`, or undefined for anything else. */
const word = (tokens, at) => (tokens[at]?.word ? tokens[at].v : undefined);

// ---- what a statement uses ------------------------------------------------

/** Names that are never another object. */
const NOT_OBJECTS = new Set(['ME', 'SUPER', 'DATA', 'OBJECT']);

/** The include an INCLUDE statement names, whole (`BILA&I01`, `/NS/X`, `<ICON>`); undefined for any other statement. */
function includedIn(tokens) {
  if (word(tokens, 0) !== 'INCLUDE' || ['TYPE', 'STRUCTURE'].includes(word(tokens, 1))) return undefined;
  if (word(tokens, 1) === undefined && tokens[1]?.v !== '<') return undefined;
  let name = tokens[1].raw;
  for (let at = 2; tokens[at]?.glued; at += 1) name += tokens[at].raw;
  return name.toUpperCase();
}

/**
 * The names `text` declares of its own: its classes and interfaces, and the
 * types of TYPES (not a structure's components). One declared elsewhere
 * (LOAD, DEFERRED PUBLIC) is none.
 */
function declaredIn(text) {
  const names = [];
  let depth = 0;
  for (const { tokens } of statementsOf(text)) {
    const [first, second] = [word(tokens, 0), word(tokens, 1)];
    if (second === undefined) continue;
    const has = (wanted) => tokens.some((_token, at) => at > 1 && word(tokens, at) === wanted);
    if ((first === 'CLASS' && word(tokens, 2) === 'DEFINITION') || first === 'INTERFACE') {
      if (!has('LOAD') && !(has('DEFERRED') && has('PUBLIC'))) names.push(second);
    } else if (first === 'TYPES') {
      const part = word(tokens, 2) === 'OF' ? second : undefined;
      if (part === 'END') depth -= 1;
      else if (depth === 0) names.push(part === 'BEGIN' ? (word(tokens, 3) ?? second) : second);
      if (part === 'BEGIN') depth += 1;
    }
  }
  return names;
}

/** Whether the word at `at` is joined to a macro's placeholder (`cl_&1`): no name of anything. */
const isOpen = (tokens, at) =>
  (tokens[at - 1]?.v === '&' && tokens[at].glued) || (tokens[at + 1]?.v === '&' && tokens[at + 1].glued);

/**
 * The objects a statement names, each { kind, name, line }: only names
 * written in the code. A name held in a variable — the dynamic part of a
 * dynamic call, `(lv_name)` — is none; the statement's other names are.
 */
function usesOf(tokens) {
  const uses = [];
  const use = (kind, at) => {
    const name = word(tokens, at);
    if (name !== undefined && !isOpen(tokens, at)) uses.push({ kind, name, line: tokens[at].line });
  };
  const [first, second] = [word(tokens, 0), word(tokens, 1)];
  if (first === 'CALL' && second === 'FUNCTION' && tokens[2]?.literal && !tokens[2].v.includes('&')) {
    uses.push({ kind: 'function', name: tokens[2].v.toUpperCase(), line: tokens[2].line });
  }
  if (first === 'SUBMIT') use('submit', 1);
  const included = includedIn(tokens);
  if (included !== undefined) uses.push({ kind: 'include', name: included, line: tokens[1].line });
  if (first === 'PERFORM' && second !== undefined) {
    if (tokens[2]?.v === '(' && tokens[2].glued && tokens[4]?.v === ')') use('perform', 3);
    for (let at = 2; at < tokens.length; at += 1) {
      if (word(tokens, at) === 'IN' && word(tokens, at + 1) === 'PROGRAM') use('perform', at + 2);
    }
  }
  if (first === 'INTERFACES') use('interface', 1);
  if (first === 'CREATE' && second === 'OBJECT') {
    for (let at = 3; at < tokens.length; at += 1) {
      if (word(tokens, at) === 'TYPE') {
        use('create-object', at + 1);
        break;
      }
    }
  }
  for (let at = 0; at < tokens.length; at += 1) {
    const v = word(tokens, at);
    if (v !== undefined && tokens[at + 1]?.v === '=>' && tokens[at + 1].glued && word(tokens, at + 2) !== undefined) {
      const before = tokens[at - 1]?.v;
      if (before !== '=>' && before !== '->') use('static', at);
    }
    if ((v === 'NEW' || v === 'CAST') && tokens[at + 2]?.v === '(' && tokens[at + 2].glued) {
      use(v === 'NEW' ? 'new' : 'cast', at + 1);
    }
    if (v === 'TYPE' && word(tokens, at + 1) === 'REF' && word(tokens, at + 2) === 'TO') {
      use('type-ref', at + 3);
    }
    if (v === 'INHERITING' && word(tokens, at + 1) === 'FROM') use('inherits', at + 2);
  }
  return uses;
}

/** The kinds of use a local class or interface of the object may answer: never a program or a function. */
const CLASS_KINDS = new Set(['static', 'new', 'cast', 'type-ref', 'create-object', 'inherits', 'interface']);
/** The built-in types: what a reference or NEW names with one is a data reference, no class. */
const BUILT_IN_TYPES = new Set([
  'ANY', 'B', 'C', 'CLIKE', 'CSEQUENCE', 'D', 'DATA', 'DECFLOAT', 'DECFLOAT16', 'DECFLOAT34', 'F', 'I', 'INT8', 'N', 'NUMERIC',
  'P', 'S', 'SIMPLE', 'STRING', 'T', 'TABLE', 'UTCLONG', 'X', 'XSEQUENCE', 'XSTRING',
]);

// ---- the scope ------------------------------------------------------------

const objects = [];
const notRead = [];
/**
 * Whether the development is worked out from the root alone: it then bounds
 * the walk, and of its changes those are read that touch an object the walk
 * read. One that is given is asked about: all its changes are read.
 */
const boundsOnly = args.root !== undefined && [args.development, args.packages, args.transports, args.namespace].every((given) => given === undefined);
/** With `boundsOnly`, the development's changes that touch nothing the walk read, by `TYPE NAME`: named, no unit of the corpus. */
const elsewhere = new Map();

/** What the scope itself lacks: a package or a transport not listed whole. */
const scopeGaps = [];
let corpus;

/** The short texts the searches answered, by `TYPE NAME`. */
const shortTexts = new Map();

/**
 * The objects a package listing names, each with the package it is listed
 * under (`listed_in`). A package SAP refused, and a node it listed without
 * loading it, are gaps in `gaps`: what they hold is not in the listing.
 * `kind`: the main type the listing is read for; a node of another is no gap.
 */
function contentsOf(contents, gaps, kind = '') {
  const items = [];
  for (const listing of contents.packages ?? []) {
    for (const error of listing.errors ?? []) {
      gaps.push({ package: listing.package_name, code: 'contents_unread', message: error.message });
    }
    for (const item of listing.items ?? []) {
      if (item.not_loaded === true) {
        if (item.object_type && !item.object_type.startsWith(kind)) continue;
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

/** The gaps of a transport's answer `read`: each object SAP lists without a name or a type. */
function incompleteOf(read, number) {
  return (read.incomplete_objects ?? []).map((entry) => ({
    transport: number,
    code: 'incomplete_object',
    message: `SAP lists an object without its name or its type: ${JSON.stringify(entry)}`,
  }));
}

if (args.root !== undefined) {
  const type = String(args.root.type).toUpperCase();
  corpus = args.name ?? `${type.slice(0, 4)} ${String(args.root.name).toUpperCase()} and what it reaches`;
} else if (args.transport !== undefined) {
  const transport = String(args.transport).toUpperCase();
  corpus = args.name ?? `TRANSPORT ${transport}`;
  const read = await call(
    'ReadTransportObjects',
    { transport_number: transport, detail: 'medium' },
    0,
  );
  scopeGaps.push(...incompleteOf(read, transport));
  const seen = new Set();
  const add = (type, name) => {
    const key = `${type} ${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    objects.push({ type, name });
  };
  const functionNames = [];
  for (const entry of read.objects ?? []) {
    const pgmid = String(entry.pgmid ?? 'R3TR').toUpperCase();
    const type = String(entry.type ?? '').toUpperCase();
    const name = String(entry.name ?? '').toUpperCase();
    if (pgmid === 'R3TR' && READ_TYPES[type] !== undefined) {
      add(READ_TYPES[type], name);
    } else if (pgmid === 'LIMU' && CLASS_PARTS.has(type)) {
      // A part of a class: its name is the class's, padded to 30, then the part's.
      add('CLAS/OC', name.slice(0, 30).trim());
    } else if (pgmid === 'LIMU' && type === 'FUNC') {
      functionNames.push(name);
    } else {
      notRead.push({ type: `${pgmid} ${type}`, name, reason: 'no units of code read for this entry' });
    }
  }
  for (const answer of await resolveAll(functionNames.map((name) => ({ how: 'function', name })))) {
    if (answer.target !== undefined) add(answer.target.type, answer.target.name);
    else notRead.push({ type: 'LIMU FUNC', name: answer.wanted.name, reason: answer.failed ?? 'its function group was not found' });
  }
} else if (args.development !== undefined) {
  corpus = args.name ?? 'the development';
} else if (args.package !== undefined) {
  const pkg = String(args.package).toUpperCase();
  corpus = args.name ?? `DEVC ${pkg}`;
  const contents = await call(
    'GetPackageContents',
    { package_name: pkg, include_subpackages: args.subpackages === true, detail: 'full' },
    0,
  );
  const seen = new Set();
  for (const item of contentsOf(contents, scopeGaps)) {
    if (item.is_package || item.role !== 'result') continue;
    const key = `${item.object_type} ${item.object_name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (READ_CODES.has(item.object_type)) {
      objects.push({
        type: item.object_type,
        name: item.object_name,
        ...(typeof item.package === 'string' ? { package: item.package } : {}),
      });
    } else {
      notRead.push({
        type: item.object_type,
        name: item.object_name,
        reason:
          item.object_type === 'PROG/I'
            ? 'an include: its units are read with its main program'
            : 'no units of code read for this type',
      });
    }
  }
} else {
  for (const given of args.objects) {
    const type = String(given.type).toUpperCase();
    const code = READ_TYPES[type] ?? type;
    if (!READ_CODES.has(code)) {
      throw new Error(`${given.name}: type ${given.type} is not one the corpus reads (CLAS, INTF, PROG, FUGR)`);
    }
    const name = String(given.name).toUpperCase();
    // The same object given twice, by its type or by its code, is one.
    if (!objects.some((object) => object.type === code && object.name === name)) objects.push({ type: code, name });
  }
  const [first] = objects;
  corpus =
    args.name ??
    (first === undefined
      ? 'no objects'
      : `${first.type.slice(0, 4)} ${first.name}${objects.length > 1 ? ` and ${objects.length - 1} more` : ''}`);
}

// ---- one object: its outline, its units, their candidates -------------------

/** The class a method belongs to: its innermost scope, else the object. */
function classOf(object, element) {
  return (element.scope.at(-1) ?? object.name).toUpperCase();
}

/** The part name of a unit: a method of a class not the object's as CLASS=>METHOD. */
function partOf(object, element, level) {
  if (level === 'method') {
    const owner = classOf(object, element);
    return owner === object.name ? element.name : `${owner}=>${element.name}`;
  }
  const occurrence = element.address?.occurrence;
  return occurrence !== undefined && occurrence > 1
    ? `${element.name} (${occurrence})`
    : element.name;
}

/**
 * A part's code and where its lines come from: `segments`, each a source
 * piece { include, first_line, last_line, unit_line } (unit_line: its first
 * line in the unit's text), and `gaps`, each an INCLUDE an expanded part
 * could not read, with SAP's error where it gave one.
 */
function codeOf(part) {
  if (part.kind === 'part') {
    return {
      text: part.text,
      segments: [
        { include: part.include, first_line: part.first_line, last_line: part.last_line, unit_line: 1 },
      ],
      gaps: [],
      complete: true,
    };
  }
  const texts = [];
  const segments = [];
  const gaps = [];
  let unitLine = 1;
  for (const segment of part.segments) {
    if (segment.kind === 'source') {
      texts.push(segment.text);
      segments.push({
        include: segment.include,
        first_line: segment.first_line,
        last_line: segment.last_line,
        unit_line: unitLine,
      });
      unitLine += segment.text.split('\n').length;
    } else {
      gaps.push({
        include: segment.include,
        line: segment.line,
        name: segment.name,
        reason: segment.reason,
        ...(segment.error === undefined ? {} : { error: segment.error }),
      });
    }
  }
  return { text: texts.join('\n'), segments, gaps, complete: part.complete };
}

/**
 * What a segment's include is called where its code is read: an include's or
 * a program's name, a class's, with the kind of a local include after it.
 */
function codeName(include) {
  const address = String(include);
  if (!address.startsWith('/sap/bc/adt/')) return address;
  const parts = address.split('/');
  const name = (at) => decodeURIComponent(parts[at]).toUpperCase();
  const source = parts.lastIndexOf('source');
  // A class's local include: …/classes/<class>/includes/<kind>.
  if (source === -1) return parts.at(-2) === 'includes' ? `${name(parts.length - 3)} (${parts.at(-1)})` : name(parts.length - 1);
  if (parts[source - 2] !== 'groups') return name(source - 1);
  const group = name(source - 1);
  const cut = group.lastIndexOf('/') + 1;
  return `${group.slice(0, cut)}SAPL${group.slice(cut)}`;
}

/**
 * A unit's code as its resource holds it: each line behind its number in its
 * include (`196: code`), as the tools answer a part, and a line `## <include>`
 * before the first line of each include. `?` is the number of a line SAP
 * places nowhere.
 */
function numberedCode(text, segments) {
  if (text === '') return '';
  const lines = text.split('\n');
  const out = [];
  let include;
  segments.forEach((segment, at) => {
    const name = codeName(segment.include);
    if (name !== include) out.push(`## ${name}`);
    include = name;
    const end = segments[at + 1]?.unit_line ?? lines.length + 1;
    for (let line = segment.unit_line; line < end; line += 1) {
      out.push(`${segment.first_line === null ? '?' : segment.first_line + line - segment.unit_line}: ${lines[line - 1]}`);
    }
  });
  return out.join('\n');
}

/** Where line `line` of a unit stands: its include and the line there. */
function placeOf(segments, line) {
  for (const segment of segments) {
    const offset = line - segment.unit_line;
    if (offset >= 0 && segment.first_line !== null && segment.first_line + offset <= segment.last_line) {
      return { include: segment.include, include_line: segment.first_line + offset };
    }
  }
  return {};
}

/** The words a statement that makes a dynamic call opens with (`DYNAMIC`). */
const DYNAMIC_OPENERS = new Set(['CALL', 'PERFORM', 'SUBMIT', 'CREATE']);

/** The dynamic calls of a unit's code, each with its place: the text of a statement only where its first word may open one. */
function candidatesOf(unit, text, segments) {
  return statementsOf(text).flatMap(({ tokens, line }) => {
    if (!DYNAMIC_OPENERS.has(word(tokens, 0))) return [];
    const statement = writtenAs(tokens);
    const kind = dynamicKind(statement);
    return kind === undefined ? [] : [{ unit, line, ...placeOf(segments, line), kind, statement }];
  });
}

/**
 * The logical database a program's metadata names (its `logicalDatabase`
 * element's reference), read by plain code; undefined for none.
 */
function logicalDatabaseOf(xml) {
  const at = xml.indexOf('logicalDatabase');
  if (at === -1) return undefined;
  const tagEnd = xml.indexOf('>', at);
  if (tagEnd === -1 || xml[tagEnd - 1] === '/') return undefined;
  const closing = xml.indexOf('logicalDatabase', tagEnd);
  const inside = xml.slice(tagEnd, closing === -1 ? xml.length : closing);
  const named = inside.indexOf('name="');
  if (named === -1) return undefined;
  const value = inside.slice(named + 6, inside.indexOf('"', named + 6)).trim();
  return value === '' ? undefined : value.toUpperCase();
}

/** The static references of `texts` (each code read from `object`), the object's local names left out of its class uses. */
function referencesOf(texts, localNames) {
  const refs = [];
  for (const text of texts) {
    for (const statement of statementsOf(text)) {
      for (const used of usesOf(statement.tokens)) {
        if (NOT_OBJECTS.has(used.name)) continue;
        if (CLASS_KINDS.has(used.kind) && (localNames.has(used.name) || BUILT_IN_TYPES.has(used.name))) continue;
        refs.push({ kind: used.kind, name: used.name });
      }
    }
  }
  return refs;
}

/** The index of the outline's element an error of it is about. */
const elementOf = (error) => error.details?.element_index ?? error.details?.element_indices?.[0];

/** The gaps of an outline: each element's declaration or address SAP, or the analysis, refused. */
function outlineGaps(object, outline) {
  return (outline.errors ?? []).map((error) => {
    const at = elementOf(error);
    return {
      object_type: object.type,
      object_name: object.name,
      part: outline.elements[at]?.name ?? null,
      code: error.code,
      message: error.message,
    };
  });
}

/**
 * The outline of `object` by its parts; with `units`, the code of its units
 * beside it, in the same call: the server reads an include, the outline and
 * a unit's position once for both. Throws where the outline cannot be read.
 */
const outlineOf = (object, key, units = false) =>
  call(
    'GetObjectOutline',
    {
      object_type: object.type,
      object_name: object.name,
      view: 'parts',
      ...(units ? { source_of: unitTypesOf(object) } : {}),
    },
    key,
  );

/** The reads of the include `name`, of the main source of the program `name`, and of its metadata. */
const includeRead = (name) => ({ tool: 'GetInclude', input: { include_name: name } });
const mainRead = (name) => ({ tool: 'GetProgram', input: { program_name: name } });
const metadataRead = (name) => ({ tool: 'GetProgram', input: { program_name: name, part: 'metadata' } });
/** The read of an object's own source, by its type. */
const SOURCE_READS = {
  'PROG/P': mainRead,
  'FUGR/F': (name) => ({ tool: 'GetFunctionGroup', input: { function_group_name: name } }),
  'CLAS/OC': (name) => ({ tool: 'GetClass', input: { class_name: name } }),
  'INTF/OI': (name) => ({ tool: 'GetInterface', input: { interface_name: name } }),
};
/** The address of an object's own source, by its type, where its outline names nothing there. */
const SOURCE_ADDRESSES = { 'PROG/P': 'programs/programs', 'FUGR/F': 'functions/groups', 'CLAS/OC': 'oo/classes', 'INTF/OI': 'oo/interfaces' };
/** The address of the object `name` under `path`. */
const addressAt = (path, name) => `/sap/bc/adt/${path}/${encodeURIComponent(name.toLowerCase()).toLowerCase()}`;

/** The read of each local include of a class, by its kind. */
const LOCAL_READS = {
  definitions: (name) => ({ tool: 'GetLocalDefinitions', input: { class_name: name } }),
  implementations: (name) => ({ tool: 'GetLocalTypes', input: { class_name: name } }),
  macros: (name) => ({ tool: 'GetLocalMacros', input: { class_name: name } }),
  testclasses: (name) => ({ tool: 'GetLocalTestClass', input: { class_name: name } }),
};

/**
 * The object's declarations include in its outline: a function group's
 * L<group>TOP, a program's include whose name ends TOP; undefined for none.
 */
function topIn(object, outline) {
  const topName = object.type === 'FUGR/F' ? topOfGroup(object.name) : undefined;
  return outline.elements.find(
    (element) =>
      element.type.endsWith('/I') &&
      (topName === undefined ? element.name.toUpperCase().endsWith('TOP') : element.name.toUpperCase() === topName),
  );
}

/** The answers of the sources and the metadata asked for, by their read's `id`: each read once in the run, whatever number of programs includes it. */
const asked = new Map();

/**
 * The answers of `reads` ({ id, tool, input }), in order: one asked before is
 * not read again, the others are read on `key` (`readOn`).
 */
function readOnce(reads, key) {
  const fresh = reads.filter(({ id }) => !asked.has(id));
  if (fresh.length > 0) {
    const answers = readOn(fresh, key).catch((error) =>
      fresh.map(() => ({ isError: true, content: [{ type: 'text', text: String(error?.message ?? error) }] })),
    );
    fresh.forEach(({ id }, at) => asked.set(id, answers.then((all) => all[at])));
  }
  return Promise.all(reads.map(({ id }) => asked.get(id)));
}

/**
 * The answers of `reads`, each with its `id`, as `readOnce` gives them, over
 * the keys `keysOf` gives for the number not asked before (every key without
 * it): called where `readMany` may be.
 */
async function readShared(reads, keysOf = () => parallel) {
  const fresh = reads.filter(({ id }) => !asked.has(id));
  (await readMany(fresh, keysOf(fresh.length))).forEach((answer, at) => asked.set(fresh[at].id, Promise.resolve(answer)));
  return Promise.all(reads.map(({ id }) => asked.get(id)));
}

/** A source read's answer as `sourceIn` reads it: the text a units outline carried. */
const carriedAnswer = (text) => ({ isError: false, content: [], structuredContent: { answer: { kind: 'answer', data: { source: text } } } });

/** The sources each units outline carried, by the id of their read: those its units were read from. */
const carriedIn = new WeakMap();

/**
 * `outline`, the units outline of `object`, with the sources it carries held
 * in `asked`: the outline call answers each include it read the units from
 * once, whole (`include_texts`), so the read `sourcesOf` asks for it — an
 * include's, a program's own source, a class's own source or local include —
 * is not sent again. A source it does
 * not carry is read as before. What it carries is kept for `object` too
 * (`carriedIn`): its units and the code outside them are cut from the one
 * revision its units were read from, whichever revision another object's
 * outline carried before.
 */
function carriedBy(object, outline) {
  const carried = new Map();
  // A program's own source, a class's and each of its local includes, by their address.
  const owned = new Map(
    sourcesOf(object, outline)
      .filter(({ id }) => id.startsWith(`${object.type} `) && (object.type === 'PROG/P' || object.type === 'CLAS/OC'))
      .map(({ id, address }) => [address.toLowerCase(), id]),
  );
  for (const { include, text } of outline.include_texts ?? []) {
    const address = String(include).split('?')[0];
    const parts = address.split('/');
    const isInclude = parts.at(-1) === 'main' && parts.at(-2) === 'source' && parts.at(-4) === 'includes' && (parts.at(-5) === 'programs' || parts.at(-6) === 'groups');
    const id = isInclude ? `include ${includeName(address)}` : owned.get(address.toLowerCase());
    if (id === undefined) continue;
    carried.set(id, carriedAnswer(text));
    if (!asked.has(id)) asked.set(id, Promise.resolve(carriedAnswer(text)));
  }
  carriedIn.set(outline, carried);
  return outline;
}

/** The answers of `reads` for the object whose units `outline` holds: what the outline carried, the others as `readOnce` gives them. */
async function readFor(outline, reads, key) {
  const carried = carriedIn.get(outline) ?? new Map();
  const answers = await readOnce(reads.filter(({ id }) => !carried.has(id)), key);
  let next = 0;
  return reads.map(({ id }) => {
    if (carried.has(id)) return carried.get(id);
    next += 1;
    return answers[next - 1];
  });
}

/** L<group>U, a namespace kept before the L: the start of the includes SAP writes for a function group's modules. */
const modulePrefix = (group) => `${topOfGroup(group).slice(0, -3)}U`;

/** Whether the include `name` of a function group is named as one of a function module's is: L<group>Unn. */
function namedAsModule(object, name) {
  if (object.type !== 'FUGR/F') return false;
  const prefix = modulePrefix(object.name);
  const last = name.at(-1);
  return name.startsWith(prefix) && name.length === prefix.length + 2 && last >= '0' && last <= '9';
}

/** The include of a function group that includes its modules' includes: L<group>UXX. */
const modulesOf = (object) => (object.type === 'FUGR/F' ? `${modulePrefix(object.name)}XX` : undefined);

/**
 * The name an object's source goes by, from its address: an include's name
 * (`includeName`), a class's local include by its kind.
 */
function sourceName(address) {
  const parts = String(address).split('/');
  return parts.lastIndexOf('source') < 1 && parts.at(-2) === 'includes' ? parts.at(-1) : includeName(address);
}

/** The name an object's own source goes by: a function group's main program SAPL<group>, else the object's. */
function ownSource(object) {
  const cut = object.name.lastIndexOf('/') + 1;
  return object.type === 'FUGR/F' ? `${object.name.slice(0, cut)}SAPL${object.name.slice(cut)}` : object.name;
}

/** An include's source, by its name: { id, name, address, tool, input }. */
const includeSource = (name) => ({ id: `include ${name}`, name, address: `${addressAt('programs/includes', name)}/source/main`, ...includeRead(name) });

/** The read of a program's metadata, with its `id`. */
const metadataOf = (object) => ({ id: `metadata ${object.name}`, ...metadataRead(object.name) });

/**
 * The sources `object` is made of, as its outline names them, each { id,
 * name, address, tool, input }: its own — for a function group its main
 * program —, a class's four local includes (`optional`: a class need not
 * have one), and every include of a program or a function group, whoever owns
 * it, as its FORMs are read. Not among them: an include its units name as
 * refused already, and one named as a function module's, which `readSources`
 * asks L<group>UXX about.
 */
function sourcesOf(object, outline) {
  const refused = new Set(refusedIn(outline));
  const own = ownSource(object);
  const listed = new Set(outline.elements.map((element) => sourceName(element.include)));
  const sources = new Map();
  sources.set(own, { id: `${object.type} ${object.name}`, name: own, address: `${addressAt(SOURCE_ADDRESSES[object.type], object.name)}/source/main`, ...SOURCE_READS[object.type](object.name) });
  if (object.type === 'CLAS/OC') {
    for (const [kind, read] of Object.entries(LOCAL_READS)) {
      sources.set(kind, {
        id: `${object.type} ${object.name} ${kind}`,
        name: kind,
        address: `${addressAt('oo/classes', object.name)}/includes/${kind}`,
        optional: !listed.has(kind),
        ...read(object.name),
      });
    }
  }
  for (const element of outline.elements) {
    const name = element.name.toUpperCase();
    if (!element.type.endsWith('/I') || sources.has(name) || refused.has(name) || namedAsModule(object, name)) continue;
    sources.set(name, includeSource(name));
  }
  return [...sources.values()];
}

/** The includes the units of `outline` name and SAP refused, each a gap of its unit. */
const refusedIn = (outline) =>
  (outline.parts ?? []).flatMap((part) =>
    (part.segments ?? []).filter((segment) => segment.kind === 'gap' && segment.error !== undefined).map((segment) => segment.name.toUpperCase()),
  );

/** The outline of `object` with its units: { read }, or { failed }, why it has none. */
async function outlineRead(object, key) {
  try {
    return { read: carriedBy(object, await outlineOf(object, key, true)) };
  } catch (error) {
    return { failed: String(error?.message ?? error) };
  }
}

/** What `object` is read from besides its units: the sources `outline` names, and a program's metadata. */
const readsOf = (object, outline) => [...sourcesOf(object, outline), ...(object.type === 'PROG/P' ? [metadataOf(object)] : [])];

/** The reads of `objects`, each with its outline in `before`, each once; none of an object whose outline was refused. */
function readsOfAll(objects, before) {
  const reads = new Map();
  for (const object of objects) {
    const outline = before.get(objectKey(object)).read;
    if (outline === undefined) continue;
    for (const each of readsOf(object, outline)) reads.set(each.id, each);
  }
  return [...reads.values()];
}

/**
 * The keys `count` reads of one object, or of a few, are divided over: as
 * many as get at least as many reads each as the run has keys, at least one.
 * Reads that go in one request cost little more together than one does, so
 * only an object of many sources is worth more requests than one.
 */
const keysFor = (count) => Math.min(parallel, Math.max(1, Math.floor(count / parallel)));

/**
 * The results of `work(object, key, before, keys)` for each of `objects`, in
 * order. `before`: the outline read here of an object that `whole` says is
 * read whole ({ read } or { failed }), its sources and metadata in `asked`
 * where they were read here too; undefined for the others.
 *
 * Where the objects read whole are more than the run has keys, their
 * outlines are read first, then the sources of all of them together, over
 * every key. Otherwise each object has a key, and is read on it alone; only
 * one whose sources are worth several keys (`keysFor`) waits until the others
 * are done and every key is free, and the sources of all such objects are
 * read together over the keys. `keys`: those an object writes its units on —
 * its own `key`, or, for such objects no more than the keys, the keys shared
 * out among them.
 */
async function readEach(objects, whole, work) {
  const before = new Map();
  const wholes = objects.filter(whole);
  const many = wholes.length > parallel;
  if (many) {
    const outlines = await inLanes(wholes, outlineRead);
    wholes.forEach((object, at) => before.set(objectKey(object), outlines[at]));
    await readShared(readsOfAll(wholes, before));
  }
  const large = [];
  const results = await inLanes(objects, async (object, key) => {
    if (!many && whole(object)) {
      const outline = await outlineRead(object, key);
      before.set(objectKey(object), outline);
      if (outline.read !== undefined && keysFor(readsOf(object, outline.read).length) > 1) {
        large.push(object);
        return undefined;
      }
    }
    return work(object, key, before.get(objectKey(object)), [key]);
  });
  if (large.length === 0) return results;
  await readShared(readsOfAll(large, before), keysFor);
  const shared = (at) => Array.from({ length: parallel }, (_each, key) => key).filter((key) => key % large.length === at);
  const waited =
    large.length <= parallel
      ? await Promise.all(large.map((object, at) => work(object, shared(at)[0], before.get(objectKey(object)), shared(at))))
      : await inLanes(large, (object, key) => work(object, key, before.get(objectKey(object)), [key]));
  large.forEach((object, at) => {
    results[objects.indexOf(object)] = waited[at];
  });
  return results;
}

/** The includes the code `text` names, each { name, optional }: `optional` under IF FOUND. A macro's placeholder names none. */
function includesIn(text) {
  if (!text.toUpperCase().includes('INCLUDE')) return [];
  return statementsOf(text).flatMap(({ tokens }) => {
    const name = includedIn(tokens);
    if (name === undefined) return [];
    return [{ name, optional: tokens.some((token, at) => word(tokens, at) === 'IF' && word(tokens, at + 1) === 'FOUND') }];
  });
}

/**
 * Every source of `object` on `key`, with those only its code names: by name,
 * { text, address } or { failed }. An optional one that does not exist is
 * none. An include SAP writes for a function module (L<group>UXX names them)
 * is none either: its code is the module's unit. `modules`: their names.
 */
async function readSources(object, outline, key) {
  const sources = new Map();
  const modules = new Set();
  let wanted = sourcesOf(object, outline);
  const known = new Set([...wanted.map(({ name }) => name), ...refusedIn(outline)]);
  /** Those named as a module's: read only where L<group>UXX does not name them. */
  const named = new Set(
    outline.elements.filter((element) => element.type.endsWith('/I')).map((element) => element.name.toUpperCase()).filter((name) => namedAsModule(object, name)),
  );
  let together = object.type === 'PROG/P' ? [metadataOf(object)] : [];
  while (wanted.length > 0) {
    const answers = await readFor(outline, [...wanted, ...together], key);
    together = [];
    const next = [];
    const want = (name, optional) => {
      if (known.has(name)) return;
      known.add(name);
      next.push({ ...includeSource(name), optional });
    };
    wanted.forEach(({ name, address, tool, optional }, at) => {
      const { read: text, failed } = settled(tool, answers[at], sourceIn);
      if (text === undefined) {
        if (!(optional && failed.includes('"status":404'))) sources.set(name, { failed });
        return;
      }
      sources.set(name, { text, address });
      for (const each of includesIn(text)) {
        if (name === modulesOf(object)) modules.add(each.name);
        else if (namedAsModule(object, each.name)) named.add(each.name);
        else want(each.name, each.optional);
      }
    });
    // What L<group>UXX does not name is the group's own code, whatever its name.
    if (next.length === 0 && sources.get(modulesOf(object))?.text !== undefined) {
      for (const name of named) if (!modules.has(name)) want(name, false);
    }
    wanted = next;
  }
  return { sources, modules: [...new Set([...modules, ...named])].filter((name) => !sources.has(name)) };
}

/** The lines of a source; what follows its last line break is none. */
function linesOf(text) {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

/**
 * The lines of the source `text` that `held` ([first, last] each) leaves out:
 * { text, stretches }, each stretch { first_line, last_line, unit_line } at
 * its place in the text; undefined where every line is held.
 */
function restOf(text, held) {
  const lines = linesOf(text);
  const kept = [];
  const stretches = [];
  let next = 1;
  const until = (end) => {
    if (end < next) return;
    stretches.push({ first_line: next, last_line: end, unit_line: kept.length + 1 });
    for (let line = next; line <= end; line += 1) kept.push(lines[line - 1]);
  };
  for (const [first, last] of [...held].sort((a, b) => a[0] - b[0])) {
    until(Math.min(first - 1, lines.length));
    next = Math.max(next, last + 1);
  }
  until(lines.length);
  return stretches.length === 0 ? undefined : { text: kept.join('\n'), stretches };
}

/**
 * Reads one object: its outline, its units, their candidates; with
 * `follow`, also the static references its code makes (and a program's
 * logical database, from its metadata), for the walk from a root. `before`:
 * the outline `readEach` read of it. `keys`: those its units' code is
 * written on, in their order.
 */
async function readObject(object, key, follow = false, before = undefined, keys = [key]) {
  const main = object.type.slice(0, 4);
  if (before?.failed !== undefined) throw new Error(before.failed);
  const outline = before?.read ?? carriedBy(object, await outlineOf(object, key, true));
  const { sources, modules } = await readSources(object, outline, key);
  const objectResource = {
      object_type: object.type,
      object_name: object.name,
      version: outline.version,
      elements: outline.elements.map((element) => ({
        type: element.type,
        name: element.name,
        scope: element.scope,
        include: element.include,
        first_line: element.first_line ?? null,
        last_line: element.last_line ?? null,
        readable: element.readable,
      })),
      declarations: outline.interfaces
        .filter((declaration) => typeof declaration.text === 'string')
        .map((declaration) => ({
          include: declaration.include,
          first_line: declaration.first_line ?? null,
          text: declaration.text,
        })),
      sources: [...sources].filter(([, { text }]) => text !== undefined).map(([name, { text }]) => ({ name, lines: linesOf(text).length })),
      ...(modules.length === 0 ? {} : { module_includes: modules }),
  };
  // What the outline lists as readable and no unit holds, by kind.
  const notUnits = {};
  for (const { type, readable } of outline.elements) {
    if (readable && levelOf(type) === undefined) notUnits[type] = (notUnits[type] ?? 0) + 1;
  }
  const units = [];
  const gaps = outlineGaps(object, outline);
  const candidates = [];
  const texts = outline.interfaces
    .filter((declaration) => typeof declaration.text === 'string')
    .map((declaration) => declaration.text);
  const topName = topIn(object, outline)?.name.toUpperCase();
  const codes = (outline.parts ?? []).map((part) => ({ part, code: codeOf(part) }));
  // The lines the units hold of each source, by its name, and its address.
  const held = new Map();
  const addresses = new Map(outline.elements.map((element) => [sourceName(element.include), element.include]));
  for (const { include, first_line, last_line } of codes.flatMap(({ code }) => code.segments)) {
    if (first_line === null) continue;
    const name = sourceName(include);
    addresses.set(name, include);
    held.set(name, [...(held.get(name) ?? []), [first_line, last_line]]);
  }
  /** The units of the code outside the others, by their source. */
  const restUnits = new Map();
  /** Where the code of the `element` refused stands, in words: a unit's that is none of its own, in the one that holds its source's lines. */
  const standsIn = (element) => {
    const unit = element === undefined || levelOf(element.type) === undefined ? undefined : restUnits.get(sourceName(element.include));
    return unit === undefined ? '' : `; it is no unit of its own: its code is in ${unit}`;
  };
  /** The units' code to write, in order, each { entry, text, description }: the unit's URI is set once it is written. */
  const unwritten = [];
  /** The unit of the lines of the source `name` no other unit holds: the whole include where none holds any. */
  const restUnit = (name, { text, address }) => {
    const rest = restOf(text, held.get(name) ?? []);
    if (rest === undefined) return;
    const unit = `${main} ${object.name} / declarations ${name}`;
    const description = `${unit}: ${held.has(name) ? 'the code outside the other units' : 'full code'}`;
    const segments = rest.stretches.map((stretch) => ({ include: addresses.get(name) ?? address, ...stretch }));
    texts.push(rest.text);
    restUnits.set(name, unit);
    const entry = {
      uri: undefined,
      description,
      unit,
      object_type: object.type,
      object_name: object.name,
      level: 'declarations',
      part: name,
      name,
      complete: true,
      segments,
    };
    units.push(entry);
    unwritten.push({ entry, text: numberedCode(rest.text, segments), description });
    candidates.push(...candidatesOf(unit, rest.text, segments));
  };
  for (const [name, { failed }] of sources) {
    if (failed === undefined) continue;
    gaps.push({
      object_type: object.type,
      object_name: object.name,
      part: name,
      code: 'read_failed',
      message: `${name === topName ? 'its declarations are' : 'its code outside the units is'} not read: ${failed}`,
    });
  }
  if (sources.get(topName)?.text !== undefined) restUnit(topName, sources.get(topName));
  const refusedWhole =
    outline.source_refused === undefined
      ? undefined
      : {
          object_type: object.type,
          object_name: object.name,
          part: null,
          code: 'read_failed',
          message: `its units are not read: ${outline.source_refused.message}`,
        };
  if (refusedWhole !== undefined) gaps.push(refusedWhole);
  for (const { part, code } of codes) {
    const element = outline.elements[part.target_index];
    const level = levelOf(element.type);
    const name = partOf(object, element, level);
    const unit = `${main} ${object.name} / ${level} ${name}`;
    const description = `${unit}: ${code.complete ? 'full code' : 'incomplete code'}`;
    texts.push(code.text);
    if (level === 'function') moduleTexts.set(unit, code.text);
    const entry = {
      uri: undefined,
      description,
      unit,
      object_type: object.type,
      object_name: object.name,
      level,
      part: name,
      name: element.name.toUpperCase(),
      ...(level === 'method' ? { class: classOf(object, element) } : {}),
      complete: code.complete,
      segments: code.segments,
      ...(code.gaps.length === 0 ? {} : { gaps: code.gaps }),
    };
    units.push(entry);
    unwritten.push({ entry, text: numberedCode(code.text, code.segments), description });
    for (const gap of code.gaps) {
      gaps.push({
        object_type: object.type,
        object_name: object.name,
        part: name,
        code: gap.error?.code ?? gap.reason,
        message: gap.error?.message ?? `the INCLUDE ${gap.name} could not be read`,
        include: gap.include,
        line: gap.line,
      });
    }
    candidates.push(...candidatesOf(unit, code.text, code.segments));
  }
  // The code no unit above holds: of each source, one unit of its lines.
  for (const [name, source] of sources) {
    if (source.text !== undefined && name !== topName) restUnit(name, source);
  }
  // The units' code, over the keys the object has; their order is kept.
  const uris = await writeAll(
    unwritten.map(({ text, description }) => ({ text, description, mimeType: 'text/plain' })),
    keys,
  );
  unwritten.forEach(({ entry }, at) => {
    entry.uri = uris[at];
  });
  // The outline's own gaps come first, in the order of its errors.
  (outline.errors ?? []).forEach((error, at) => {
    gaps[at].message += standsIn(outline.elements[elementOf(error)]);
  });
  if (refusedWhole !== undefined && restUnits.size > 0) refusedWhole.message += `; they are no units of their own: the code read is in ${[...restUnits.values()].join(', ')}`;
  for (const error of outline.part_errors ?? []) {
    const element = outline.elements[error.target_index];
    gaps.push({
      object_type: object.type,
      object_name: object.name,
      part: element?.name ?? null,
      code: error.code,
      message: `${error.message}${standsIn(element)}`,
    });
  }
  const refs = [];
  // A program's logical database, from its metadata: an edge of the call
  // graph (GET <node> → PUT_<node>) and, from a root, a reference followed.
  let database;
  if (object.type === 'PROG/P') {
    const read = metadataOf(object);
    try {
      const metadata = dataOf(read.tool, (await readOnce([read], key))[0]);
      database = logicalDatabaseOf(String(metadata.metadata ?? ''));
    } catch (error) {
      gaps.push({
        object_type: object.type,
        object_name: object.name,
        part: null,
        code: 'metadata_unread',
        message: `its logical database is not known: ${String(error?.message ?? error)}`,
      });
    }
  }
  if (follow) {
    const localNames = new Set();
    for (const element of outline.elements) {
      for (const scope of element.scope) localNames.add(scope.toUpperCase());
    }
    for (const name of texts.flatMap(declaredIn)) localNames.add(name);
    localNames.delete(object.name);
    refs.push(...referencesOf(texts, localNames));
    if (database !== undefined) refs.push({ kind: 'logical-database', name: database });
  }
  // The object's resource: its outline and its units (each unit's URI and
  // description among them), written after them; the index names it.
  const description = `${main} ${object.name} / object ${object.name}: outline and units`;
  const uri = await write(
    JSON.stringify({ ...objectResource, ...(Object.keys(notUnits).length === 0 ? {} : { not_units: notUnits }), units }),
    description,
    'application/json',
    key,
  );
  return {
    object: {
      object_type: object.type,
      object_name: object.name,
      uri,
      description,
      units: units.length,
      ...(database === undefined ? {} : { logical_database: database, logical_database_program: databaseProgram(database).name }),
    },
    units,
    gaps,
    candidates,
    refs,
    includes: [...sources].filter(([name, { text }]) => text !== undefined && name !== ownSource(object) && object.type !== 'CLAS/OC').map(([name]) => name).concat(modules),
  };
}

/**
 * Reads an object one step outside the development: its outline alone —
 * its elements and the declarations its outline answers (a method's, a
 * FORM's, a function module's signature) —, no unit; nothing it uses is
 * followed.
 */
async function readBoundary(object, key) {
  const main = object.type.slice(0, 4);
  const outline = await outlineOf(object, key);
  const description = `${main} ${object.name} / object ${object.name}: outline, outside the development`;
  const uri = await write(
    JSON.stringify({
      object_type: object.type,
      object_name: object.name,
      version: outline.version,
      boundary: true,
      elements: outline.elements.map((element) => ({
        type: element.type,
        name: element.name,
        scope: element.scope,
        include: element.include,
        first_line: element.first_line ?? null,
        last_line: element.last_line ?? null,
        readable: element.readable,
      })),
      declarations: outline.interfaces
        .filter((declaration) => typeof declaration.text === 'string')
        .map((declaration) => ({
          include: declaration.include,
          first_line: declaration.first_line ?? null,
          text: declaration.text,
        })),
      units: [],
    }),
    description,
    'application/json',
    key,
  );
  return {
    object: { object_type: object.type, object_name: object.name, uri, description, units: 0 },
    units: [],
    outlined: outline.elements.map((element) => sourceName(element.include)),
    gaps: outlineGaps(object, outline),
    candidates: [],
    refs: [],
  };
}

// ---- the walk from a root ------------------------------------------------------

const objectKey = (object) => `${object.type} ${object.name}`;

/** A program name's object: a function group's SAPL… program is the group. */
function programTarget(name) {
  const cut = name.lastIndexOf('/') + 1;
  const own = name.slice(cut);
  return own.startsWith('SAPL') && own.length > 4
    ? { type: 'FUGR/F', name: name.slice(0, cut) + own.slice(4) }
    : { type: 'PROG/P', name };
}

/** A logical database's program: SAPDB<name>, its namespace kept. */
function databaseProgram(name) {
  const cut = name.lastIndexOf('/') + 1;
  return { type: 'PROG/P', name: `${name.slice(0, cut)}SAPDB${name.slice(cut)}` };
}

/**
 * What a reference reaches: an object, `{ resolve }` when only a search
 * tells it (a function module's group; a class or an interface), or
 * undefined for none (an INCLUDE is read with its main program).
 */
function targetOf(ref) {
  switch (ref.kind) {
    case 'function':
      return { resolve: 'function' };
    case 'submit':
    case 'perform':
      return programTarget(ref.name);
    case 'include':
      return undefined;
    case 'inherits':
      return { type: 'CLAS/OC', name: ref.name };
    case 'interface':
      return { type: 'INTF/OI', name: ref.name };
    case 'logical-database':
      return databaseProgram(ref.name);
    default:
      return { resolve: 'class-or-interface' };
  }
}

/** The group of a function module, from its search hit: its parent, else its URI. */
function groupOf(item) {
  const parent = item.parent;
  if (parent?.object_name && String(parent.object_type ?? '').startsWith('FUGR')) {
    return parent.object_name.toUpperCase();
  }
  const parts = String(item.uri ?? '').split('/');
  const at = parts.indexOf('groups');
  return at === -1 || parts[at + 1] === undefined ? undefined : decodeURIComponent(parts[at + 1]).toUpperCase();
}

/** What a hit names for a wanted name: a function module's group, or a class or an interface; undefined for none. */
function targetOfHit(search, hits) {
  const asked = search.how === 'function' ? 'FUGR/FF' : search.type;
  const texted = hits.find((each) => each.object_type === asked && typeof each.description === 'string' && each.description !== '');
  if (texted !== undefined) shortTexts.set(`${asked} ${search.name}`, texted.description);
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

/** The type a search of `search` asks for: a function module's, an object's own, none for a class or an interface. */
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

/** The packages asked for, by `TYPE NAME`: the package, or undefined where none was found. */
const packagesAsked = new Map();

/**
 * The packages of `objects` (each { type, name }) not yet known, found by
 * the set's search, each object asked for once in the run: a map `TYPE
 * NAME` → package. A search SAP refused is a gap.
 */
async function packagesOf(objects) {
  const named = new Map(objects.map((object) => [`${object.type} ${object.name}`, object]));
  const asked = [...named].filter(([id]) => !packagesAsked.has(id)).map(([, object]) => object);
  for (const answer of await resolveAll(asked.map(({ type, name }) => ({ how: 'object', type, name })))) {
    packagesAsked.set(`${answer.wanted.type} ${answer.wanted.name}`, answer.target?.package);
    if (answer.failed !== undefined) developmentGaps.push(packageGap(answer.wanted, answer.failed));
  }
  return new Map([...named.keys()].filter((id) => packagesAsked.get(id) !== undefined).map((id) => [id, packagesAsked.get(id)]));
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
          description: fields['adtcore:description'],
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
    packagesAsked.set(`ENHO ${wanted.name}`, target?.package);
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
    .find((object) => READ_CODES.has(object.object_type));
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
  // The development read them: its blocks, what they counted and why the others were dropped.
  const saved = development.modified;
  if (saved !== undefined) Object.assign(markers, saved.markers);
  /** Per request: its standard entries, each by `TYPE NAME`. */
  const byRequest = new Map();
  const seen = new Set();
  const wanted = [];
  /** Why each standard entry was dropped, by its key; an entry absent from it counted. */
  const why = new Map();
  for (const entry of requestEntries) {
    if (development.namespace !== undefined && entry.name.startsWith(development.namespace)) continue;
    const type = entry.type === 'REPS' ? 'PROG/I' : entry.type === 'PROG' && entry.pgmid === 'R3TR' ? 'PROG/P' : undefined;
    const key = `${type ?? `${entry.pgmid} ${entry.type}`} ${entry.name}`;
    if (!byRequest.has(entry.request)) byRequest.set(entry.request, new Set());
    byRequest.get(entry.request).add(key);
    if (type === undefined || seen.has(key)) continue;
    seen.add(key);
    const outcome = saved?.outcomes[key];
    if (outcome === undefined) wanted.push({ type, name: entry.name, key });
    else if (outcome !== 'counted') why.set(key, outcome);
  }
  if (saved !== undefined) {
    // What the development could not read is read here: its gap says what this read came to.
    const again = new Set(wanted.map(({ key }) => key));
    const kept = developmentGaps.filter((gap) => gap.code !== 'read_failed' || !again.has(`${gap.object_type} ${gap.object_name}`));
    developmentGaps.splice(0, developmentGaps.length, ...kept);
  }
  for (const keys of byRequest.values()) {
    for (const key of keys) {
      if (key.startsWith('PROG/')) continue;
      why.set(key, 'marks_not_read');
    }
  }
  const reads = wanted.map(({ type, name }) => (type === 'PROG/I' ? includeSource(name) : { id: `PROG/P ${name}`, ...mainRead(name) }));
  const answers = await readShared(reads);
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
  const found = [...(saved?.sources ?? [])];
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

/**
 * The development a URI names (a development.js resource), as it was when
 * that ran, with the requests its marks were checked against, the entries of
 * its requests and the modified sources it read; its gaps are this one's too.
 * A corpus index keeps no entries and no members: it is refused.
 */
async function developmentFrom(uri) {
  const read = JSON.parse((await call('ReadResource', { uri }, 0)).text);
  const entry = read.development;
  if (entry === undefined || entry === null) throw new Error(`${uri}: this resource names no development`);
  if (read.request_entries === undefined) {
    throw new Error(
      `${uri}: this is a corpus index, which does not keep the development's members and the entries of its requests; give the development_uri that development.js answers (run it around the root or the packages), or read this corpus as it is, from its overview`,
    );
  }
  for (const each of read.request_entries) requestEntries.push(each);
  developmentGaps.push(...(read.gaps ?? []));
  return {
    packages: new Set(entry.packages),
    namespace: entry.namespace ?? undefined,
    transports: entry.transports,
    requested: new Set(entry.requested),
    verdicts: new Map(Object.entries(read.requests_checked ?? {})),
    modified: { sources: read.modified_sources, markers: read.markers, outcomes: read.source_outcomes },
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

/** Whether the units of `each` are the code of objects, not of a modification or an enhancement. */
const isHostCode = (each) => each.kind === undefined;

/**
 * Whether a name is one of what the walk read (`read`): an object, a source
 * its units or its outline name, or an include of one of its function groups
 * (L<group>…).
 */
function namesOf(read) {
  const hosts = read.filter(isHostCode);
  const names = new Set(
    hosts.flatMap((each) => [
      each.item.name,
      ...(each.outlined ?? []),
      ...each.units.flatMap((unit) => unit.segments.map((segment) => sourceName(segment.include))),
    ]),
  );
  const groups = hosts.filter((each) => each.item.type === 'FUGR/F').map((each) => topOfGroup(each.item.name));
  return (name) => names.has(name) || groups.some((top) => name.length === top.length && name.startsWith(top.slice(0, -3)));
}

/**
 * The code of each function module the corpus read, by its unit: a module's
 * own include (L<group>Unn) is read as the module, so a block marked in that
 * include is found in it by its lines, with no read more.
 */
const moduleTexts = new Map();

/**
 * Where a function module of `read` holds the lines `first` to `last` of
 * its own include `name`, `lines` their text: the module of that include's
 * group whose code has those lines at those numbers, { unit, uri, include,
 * first_line, last_line } in a list; undefined where no module, or more than
 * one, has them.
 */
function heldInModule(read, name, first, last, lines) {
  const found = read.filter(isHostCode).flatMap((each) =>
    each.units.flatMap((unit) => {
      const text = moduleTexts.get(unit.unit);
      if (text === undefined || unit.object_type !== 'FUGR/F' || !namedAsModule({ type: unit.object_type, name: unit.object_name }, name)) return [];
      const unitLines = linesOf(text);
      // A module's unit is its code whole: one segment, the module's lines.
      return unit.segments
        .filter((segment) => lines.every((line, at) => unitLines[segment.unit_line - 1 + first + at - segment.first_line] === line))
        .map((segment) => ({ unit: unit.unit, uri: unit.uri, include: segment.include, first_line: first, last_line: last }));
    }),
  );
  return found.length === 1 ? found : undefined;
}

/**
 * Where the units of `read` hold the lines `first` to `last` of the program
 * or include `name`: { unit, uri, include, first_line, last_line } each;
 * undefined where they do not hold them all. A class of that name is none.
 */
function heldIn(read, name, first, last) {
  const held = read.filter(isHostCode).flatMap((each) =>
    each.units.flatMap((unit) =>
      unit.segments
        .filter((segment) => segment.first_line <= last && segment.last_line >= first && !segment.include.includes('/oo/') && sourceName(segment.include) === name)
        .map((segment) => ({
          unit: unit.unit,
          uri: unit.uri,
          include: segment.include,
          first_line: Math.max(first, segment.first_line),
          last_line: Math.min(last, segment.last_line),
        })),
    ),
  );
  for (let line = first; line <= last; line += 1) {
    if (!held.some((each) => each.first_line <= line && line <= each.last_line)) return undefined;
  }
  return held;
}

/**
 * The modifications, the development's own: each block its requests marked
 * is the development's, the rest of the source is not. A block is a unit;
 * one in a source `read` holds whole is no second unit, its lines stay in
 * the units that hold them. `modifications` lists every block with
 * `held_by`, the units with its lines. A source marked by another
 * development's requests alone is listed outside as a foreign modification,
 * no code read. One of an object the walk did not read is left to
 * `elsewhere`, with its blocks, where the development only bounds the walk.
 */
async function readModifications(read) {
  const touched = namesOf(read);
  const sources = (await modifiedSources()).filter(({ object, own, foreign }) => {
    if (!boundsOnly || touched(object.name)) return true;
    elsewhere.set(objectKey(object), {
      object_type: object.type,
      object_name: object.name,
      kind: own.length > 0 ? 'modification' : 'foreign-modification',
      ...(own.length > 0 ? { modifications: own.map(blockFacts) } : {}),
    });
    return false;
  });
  return inLanes(sources, async ({ object, own, foreign }, key) => {
    const main = object.type.slice(0, 4);
    const units = [];
    const modifications = [];
    for (const block of own) {
      const held =
        heldIn(read, object.name, block.first_line, block.last_line) ??
        heldInModule(read, object.name, block.first_line, block.last_line, block.text.split('\n'));
      if (held !== undefined) {
        modifications.push({ ...blockFacts(block), held_by: held });
        continue;
      }
      const unit = `${main} ${object.name} / modification ${block.first_line}`;
      const description = `${unit}: ${block.kind} ${block.request}`;
      const segments = [{ include: object.name, first_line: block.first_line, last_line: block.last_line, unit_line: 1 }];
      const uri = await write(numberedCode(block.text, segments), description, 'text/plain', key);
      units.push({
        uri,
        description,
        unit,
        object_type: object.type,
        object_name: object.name,
        level: 'modification',
        part: String(block.first_line),
        name: String(block.first_line),
        kind: block.kind,
        request: block.request,
        complete: true,
        in_development: true,
        segments,
      });
      const place = { include: object.name, first_line: block.first_line, last_line: block.last_line };
      modifications.push({ ...blockFacts(block), held_by: [{ unit, uri, ...place }] });
    }
    const kind = own.length > 0 ? 'modification' : 'foreign-modification';
    const description =
      kind === 'modification'
        ? `${main} ${object.name} / object ${object.name}: modifications of the development`
        : `${main} ${object.name} / object ${object.name}: modified by another development's requests`;
    const uri = await write(
      JSON.stringify({
        object_type: object.type,
        object_name: object.name,
        boundary: true,
        elements: [],
        declarations: [],
        units,
        ...(own.length > 0 ? { modifications } : {}),
        foreign_blocks: foreign.map(blockFacts),
      }),
      description,
      'application/json',
      key,
    );
    return {
      item: { ...object },
      depth: null,
      boundary: true,
      kind,
      ...(own.length > 0 ? { inside: true } : {}),
      changes: `${object.type} ${object.name}`,
      ...(own.length > 0 ? { modifications } : {}),
      object: { object_type: object.type, object_name: object.name, uri, description, units: units.length },
      units,
      gaps: [],
      candidates: [],
      refs: [],
    };
  });
}

/**
 * An enhancement implementation's index entry with its code as one unit:
 * `ENHO <NAME> / enhancement <NAME>: full code`, linked to what it changes
 * (`changes`, `TYPE NAME`, or null when it is not known). `number`: which of
 * its different codes this is; from the second on, the part is `<NAME> (2)`.
 * `places`: where it hooks in, `inside`: whether the development holds it,
 * null where that is not known.
 */
async function enhancementEntry(name, text, changes, pkg, key, number = 1, { places = [], inside = true } = {}) {
  const part = number === 1 ? name : `${name} (${number})`;
  const unit = `ENHO ${name} / enhancement ${part}`;
  const description = `${unit}: full code`;
  const segments = [{ include: name, first_line: 1, last_line: text === '' ? 0 : text.split('\n').length, unit_line: 1 }];
  const uri = await write(numberedCode(text, segments), description, 'text/plain', key);
  const units = [
    {
      uri,
      description,
      unit,
      object_type: 'ENHO/XHH',
      object_name: name,
      level: 'enhancement',
      part,
      name,
      complete: true,
      enhancement: name,
      in_development: inside,
      hooks: places,
      segments,
    },
  ];
  const resource =
    changes === null
      ? `ENHO ${name} / object ${part}: enhancement`
      : `ENHO ${name} / object ${part}: enhancement of ${changes.slice(0, 4)} ${changes.slice(changes.indexOf(' ') + 1)}`;
  const objectUri = await write(
    JSON.stringify({ object_type: 'ENHO/XHH', object_name: name, changes, elements: [], declarations: [], units }),
    resource,
    'application/json',
    key,
  );
  return {
    item: { type: 'ENHO/XHH', name, ...(pkg ? { package: pkg } : {}) },
    depth: null,
    boundary: false,
    kind: 'enhancement',
    inside,
    changes,
    object: { object_type: 'ENHO/XHH', object_name: name, uri: objectUri, description: resource, units: 1 },
    units,
    gaps: [],
    candidates: candidatesOf(unit, text, segments),
    refs: [],
  };
}

/** An enhancement implementation's index entry with no code of its own: listed, `implementation` its classes where it has them. */
async function enhancementListed(name, type, changes, pkg, implementation, key) {
  const description =
    implementation.length > 0
      ? `ENHO ${name} / object ${name}: BAdI implementation, implemented by ${implementation.map((each) => each.slice(each.indexOf(' ') + 1)).join(', ')}`
      : `ENHO ${name} / object ${name}: enhancement, its source unread`;
  const uri = await write(
    JSON.stringify({ object_type: type, object_name: name, changes, implementation, elements: [], declarations: [], units: [] }),
    description,
    'application/json',
    key,
  );
  return {
    item: { type, name, ...(pkg ? { package: pkg } : {}) },
    depth: null,
    boundary: false,
    kind: 'enhancement',
    changes,
    ...(implementation.length > 0 ? { implementation } : {}),
    object: { object_type: type, object_name: name, uri, description, units: 0 },
    units: [],
    gaps: [],
    candidates: [],
    refs: [],
  };
}

/**
 * What the run knows of the enhancement implementations the development
 * holds: `requested` those of its requests, `types` and `packages` those of
 * its package hierarchy and its members by name, `facts` what a development
 * URI says of them; `complete` where one named by none of these is not the
 * development's. Without a development: those the package or the request
 * lists, and for a list of objects nothing.
 */
async function developmentEnhancements() {
  const requested = new Set(requestEntries.filter((entry) => entry.type === 'ENHO').map((entry) => entry.name));
  const types = new Map();
  const packages = new Map();
  if (development === undefined) {
    for (const { type, name } of notRead) {
      const kind = listedKind(type.split(' ').at(-1));
      if (kind.startsWith('ENHO')) types.set(String(name).toUpperCase(), kind);
    }
    // Each is an object of the corpus, read or a gap: not one left unread.
    notRead.splice(0, notRead.length, ...notRead.filter(({ type }) => !type.split(' ').at(-1).startsWith('ENHO')));
    return { requested, types, packages, complete: args.objects === undefined && scopeGaps.length === 0 };
  }
  let complete = !developmentGaps.some((gap) => gap.code === 'transport_unread');
  let facts;
  if (development.members !== undefined) {
    // A development URI: its members say what they are.
    facts = new Map();
    for (const member of development.members) {
      if (member.kind !== 'enhancement') continue;
      types.set(member.object_name, member.object_type);
      if (member.package) packages.set(member.object_name, member.package);
      if (member.objects !== undefined) facts.set(member.object_name, member);
    }
    for (const entry of requestEntries) {
      if (entry.type === 'ENHO' && !types.has(entry.name)) types.set(entry.name, 'ENHO');
    }
  } else {
    for (const entry of requestEntries) {
      if (entry.type === 'ENHO') types.set(entry.name, 'ENHO');
    }
    if (development.packages.size > 0) {
      const before = modificationGaps.length;
      try {
        const contents = await call(
        'GetPackageContents',
        { package_names: [...development.packages], detail: 'full' },
          0,
        );
        for (const item of contentsOf(contents, modificationGaps, 'ENHO')) {
          const type = String(item.object_type ?? '');
          if (!type.startsWith('ENHO')) continue;
          const name = String(item.object_name).toUpperCase();
          types.set(name, listedKind(type));
          packages.set(name, typeof item.package === 'string' ? item.package : item.listed_in);
        }
      } catch (error) {
        modificationGaps.push({ code: 'contents_unread', message: String(error?.message ?? error) });
      }
      if (modificationGaps.length > before) complete = false;
    }
  }
  return { requested, types, packages, facts, complete };
}

/** Whether the development holds the enhancement `name` of the package `pkg` (undefined where it is not known): true, false, or null where nothing read tells. */
function insideOf({ requested, types, complete }, name, pkg) {
  if (requested.has(name) || types.has(name)) return true;
  if (pkg !== undefined && development !== undefined) return development.packages.has(String(pkg).toUpperCase());
  return complete ? false : null;
}

/**
 * The development's enhancement implementations no read of a hooked
 * object answered — those of its requests and of its package hierarchy:
 * - a source code plugin (ENHO/XHH) read by its name, its code one unit,
 *   linked to the object it hooks;
 * - a BAdI implementation listed, linked to its spot, with its
 *   implementing classes read as objects of the corpus;
 * - a class enhancement, or one the set cannot read, listed unread, a gap.
 * `known` holds the objects the corpus already read (`TYPE NAME`),
 * `touched` tells their names (`namesOf`): where the development only bounds
 * the walk, one known to change none of them is left to `elsewhere`.
 */
async function listEnhancements(readNames, known, touched, { types, packages, facts: given }) {
  let facts = given;
  let names = [...types.keys()].filter((name) => !readNames.has(name)).sort();
  // A request names an enhancement without its subtype: the search knows it, and the package.
  for (const [name, found] of await enhancementTypes(names.filter((name) => types.get(name) === 'ENHO'))) {
    types.set(name, found.type);
    if (found.package !== undefined && !packages.has(name)) packages.set(name, found.package);
  }
  if (facts === undefined && names.length > 0) facts = await enhancementFacts(names, types);
  if (boundsOnly) {
    const changesElsewhere = (name) => {
      const changed = facts?.get(name)?.objects ?? [];
      return changed.length > 0 && !changed.some((object) => touched(object.object_name) || (object.main_object !== undefined && touched(object.main_object.object_name)));
    };
    for (const name of names.filter(changesElsewhere)) {
      elsewhere.set(`${types.get(name)} ${name}`, { object_type: types.get(name), object_name: name, kind: 'enhancement', changes: changedBy(facts.get(name)) });
    }
    names = names.filter((name) => !elsewhere.has(`${types.get(name)} ${name}`));
  }
  // Each entry answers its gap with it; the gaps are listed in the names'
  // order once all are read, not in the order the reads end in.
  const unread = async (name, message, key) => ({
    gap: { object_type: 'ENHO', object_name: name, code: 'enhancement_unread', message },
    entry: await enhancementListed(name, types.get(name), null, packages.get(name), [], key),
  });
  const classes = new Set();
  const answered = await inLanes(names, async (name, key) => {
    const each = facts?.get(name);
    if (types.get(name) !== 'ENHO' && ENHANCEMENT_TOOLS[types.get(name)] === undefined) return unread(name, NO_ADT_READ, key);
    if (ENHANCEMENT_TOOLS[types.get(name)] === 'BADI_IMPL') {
      const implementing = [...new Set((each?.badis ?? []).map((badi) => badi.class).filter((className) => className !== ''))];
      if (implementing.length === 0) {
        return unread(name, 'a BAdI implementation: its implementing class is not known', key);
      }
      for (const className of implementing) classes.add(className);
      return {
        entry: await enhancementListed(
          name,
          types.get(name),
          changedBy(each),
          packages.get(name),
          implementing.map((className) => `CLAS/OC ${className}`),
          key,
        ),
      };
    }
    let text;
    try {
      text = await readHook(name, key);
    } catch (error) {
      return unread(name, `its source could not be read: ${String(error?.message ?? error)}`, key);
    }
    if (text === undefined) {
      return unread(name, 'an enhancement implementation of the development no read of the objects it hooks answered', key);
    }
    return { entry: await enhancementEntry(name, text, each === undefined ? null : changedBy(each), packages.get(name), key) };
  });
  for (const each of answered) {
    if (each.gap !== undefined) modificationGaps.push(each.gap);
  }
  const entries = answered.map((each) => each.entry);
  // The BAdI implementations' classes, read whole where the corpus has not.
  const wanted = [...classes]
    .filter((className) => !known.has(`CLAS/OC ${className}`))
    .map((className) => ({ type: 'CLAS/OC', name: className }));
  const read = await inLanes(wanted, async (object, key) => {
    try {
      // The class implements the development's BAdI implementation: its code is the development's.
      return { item: object, depth: null, boundary: false, ...(await readObject(object, key)) };
    } catch (error) {
      return { gap: { object_type: object.type, object_name: object.name, code: 'read_failed', message: String(error?.message ?? error) } };
    }
  });
  for (const each of read) {
    if (each.gap !== undefined) modificationGaps.push(each.gap);
  }
  return [...entries, ...read.filter((each) => each.gap === undefined)];
}

/** The type of each host of source code plug-ins, as GetEnhancements takes it. */
const HOST_TYPES = { 'PROG/P': 'program', 'CLAS/OC': 'class', 'FUGR/F': 'function_group' };

/**
 * The hosts of source code plug-ins among `read`, what the corpus read: each
 * object, { type, name, owner (`TYPE NAME`), source (the name its code goes
 * by), whole (it is read whole), includes (how many it is read with) }. Its
 * includes are no hosts: SAP lists an include's plug-ins only by parsing the
 * whole program it is in, once for each include.
 */
function hostsOf(read) {
  return read
    .filter(({ item, kind }) => kind === undefined && HOST_TYPES[item.type] !== undefined)
    .map(({ item, boundary, includes = [] }) => ({
      type: item.type,
      name: item.name,
      owner: objectKey(item),
      source: ownSource(item),
      whole: boundary !== true,
      includes: includes.length,
    }));
}

/** The object a gap of `host` is one of. */
const gapOfHost = ({ type, name }) => ({ object_type: type, object_name: name });

/** The address `uri` names, with the line its fragment starts at: { include, line }, null where it has none. */
function positionOf(uri) {
  const cut = uri.indexOf('#');
  const start = uri.slice(cut + 1).split(';').find((part) => part.startsWith('start='));
  const line = cut === -1 || start === undefined ? Number.NaN : Number(start.slice('start='.length).split(',')[0]);
  return { include: sourceName(cut === -1 ? uri : uri.slice(0, cut)), line: Number.isInteger(line) ? line : null };
}

/**
 * Where a plug-in the list of `host` names hooks in: the anchor of its entry
 * there, undefined where it has none; with a gap where it names no position.
 */
function hookedAt(host, name, [anchor] = []) {
  if (anchor === undefined) {
    modificationGaps.push({ ...gapOfHost(host), code: 'enhancement_places_unread', message: `its list names no place of the source code plug-in ${name}` });
    return undefined;
  }
  if (anchor.position_uri === undefined) {
    modificationGaps.push({ ...gapOfHost(host), code: 'enhancement_places_unread', message: `its list names no position of the source code plug-in ${name}` });
  }
  return {
    ...(anchor.position_uri === undefined ? {} : positionOf(anchor.position_uri)),
    option: anchor.full_name ?? null,
    mode: anchor.mode ?? null,
    replacing: anchor.replacing ?? null,
  };
}

/** The plug-ins kept, by name: each different code with the entry that holds it. */
const pluginsKept = new Map();

/**
 * The source code plug-ins of `hosts` (`hostsOf`), listed in one call
 * (GetEnhancements): every one of a host read whole, for it is part of what
 * runs there, whoever owns it; of an object one step outside, those the
 * development holds (its requests', or its package hierarchy's — their
 * packages in one batch). Each is a unit of its own, its source the list's
 * or, where that carries none, the read's by its name; with neither it is
 * listed unread, a gap. `held`: what `developmentEnhancements` answered;
 * `known`: entries made before, a plug-in of one at its object is not read again.
 */
async function readEnhancements(hosts, held, known = []) {
  if (hosts.length === 0) return [];
  // One entry per host, in the order asked, one SAP refused with its error.
  const answer = await mcp.call(
    'GetEnhancements',
    { objects: hosts.map(({ type, name }) => ({ object_name: name, object_type: HOST_TYPES[type] })), detail: 'medium' },
    { session: 0 },
  );
  const entries = answer.isError ? undefined : JSON.parse(textOf(answer));
  const listed = hosts.map((host, at) => {
    const entry = entries?.[at] ?? { error: `GetEnhancements: ${answer.isError ? textOf(answer) : 'no answer'}` };
    return { host, enhancements: entry.enhancements ?? [], error: entry.error };
  });
  for (const { host, error } of listed) {
    if (error !== undefined) {
      modificationGaps.push({
        ...gapOfHost(host),
        code: 'enhancements_unread',
        message: typeof error === 'string' ? error : JSON.stringify(error),
      });
    }
    if (host.includes > 0) {
      modificationGaps.push({
        ...gapOfHost(host),
        code: 'include_enhancements_unread',
        message: 'whether source code plug-ins hook into its includes, and which, is not known: SAP parses the whole program for the list of each include',
        includes: host.includes,
      });
    }
  }
  // A plug-in once, with its rows: each host it is in, and its code there.
  const byName = new Map();
  for (const { host, enhancements } of listed) {
    for (const enhancement of enhancements) {
      const name = String(enhancement.name ?? '').toUpperCase();
      if (known.some((each) => each.item.name === name && each.changes === host.owner)) continue;
      if (!byName.has(name)) byName.set(name, { name, rows: [] });
      const { rows } = byName.get(name);
      rows.push({ host, anchors: enhancement.anchors, text: enhancement.sourceCode || undefined });
    }
  }
  const all = [...byName.values()].map((each) => ({ ...each, whole: each.rows.some((row) => row.host.whole) }));
  const unknown = all.filter((each) => !each.whole && !held.requested.has(each.name));
  const packages = unknown.length === 0 ? new Map() : await packagesOf(unknown.map((each) => ({ type: 'ENHO', name: each.name })));
  const packageOfPlugin = (name) => held.packages.get(name) ?? packages.get(`ENHO ${name}`);
  const kept = all.filter((each) => each.whole || insideOf(held, each.name, packageOfPlugin(each.name)) === true);
  for (const { name, rows } of kept) for (const row of rows) row.place = hookedAt(row.host, name, row.anchors);
  const answered = await inLanes(kept, async ({ name, rows }, key) => {
    const pkg = packageOfPlugin(name);
    const inside = insideOf(held, name, pkg);
    const hooks = [...new Set(rows.map(({ host }) => host.owner))];
    const hookOf = ({ host, place = {} }) => ({
      object: host.owner,
      include: place.include ?? host.source,
      line: place.line ?? null,
      option: place.option ?? null,
      mode: place.mode ?? null,
      replacing: place.replacing ?? null,
    });
    const codes = [];
    for (const row of rows) {
      if (row.text === undefined) continue;
      let code = codes.find((each) => each.text === row.text);
      if (code === undefined) codes.push((code = { text: row.text, hooks: [], places: [] }));
      if (!code.hooks.includes(row.host.owner)) code.hooks.push(row.host.owner);
      code.places.push(hookOf(row));
    }
    let why = 'the list of the object it hooks and the read by its name answered no source';
    if (codes.length === 0) {
      try {
        const text = await readHook(name, key);
        if (text) codes.push({ text, hooks, places: rows.map(hookOf) });
      } catch (error) {
        why = `its source could not be read: ${String(error?.message ?? error)}`;
      }
    }
    const before = pluginsKept.get(name) ?? [];
    const made = [];
    if (codes.length === 0) made.push({ ...(await enhancementListed(name, 'ENHO/XHH', hooks[0], pkg, [], key)), inside });
    // Each different code is an entry of its own, at the object it was read from.
    for (const code of codes) {
      const known = before.find((each) => each.text === code.text);
      const first = known?.entry ?? (await enhancementEntry(name, code.text, code.hooks[0], pkg, key, before.length + 1, { places: code.places, inside }));
      if (known === undefined) {
        before.push({ text: code.text, entry: first });
        made.push(first);
      }
      // Each further object with the same code is an entry without code: the code is the first one's.
      for (const other of known === undefined ? code.hooks.slice(1) : code.hooks) made.push(await enhancementAlso(name, other, first, key));
    }
    pluginsKept.set(name, before);
    // An object it hooks that gave no code is linked to the first entry.
    for (const hook of hooks) {
      if (!made.some((entry) => entry.changes === hook)) made.push(await enhancementAlso(name, hook, made[0], key));
    }
    return {
      entries: made,
      ...(codes.length > 0 ? {} : { gap: { object_type: 'ENHO', object_name: name, code: 'enhancement_unread', message: why } }),
    };
  });
  // The gaps in the plugins' order, not the order their reads end in.
  for (const each of answered) {
    if (each.gap !== undefined) modificationGaps.push(each.gap);
  }
  return answered.flatMap((each) => each.entries);
}

/** The entry of an enhancement for a further object it hooks, `changes`: `first` with the link to it and no unit. */
async function enhancementAlso(name, changes, first, key) {
  const description = `ENHO ${name} / object ${name}: enhancement of ${changes.slice(0, 4)} ${changes.slice(changes.indexOf(' ') + 1)} too`;
  const uri = await write(
    JSON.stringify({ object_type: 'ENHO/XHH', object_name: name, changes, code_uri: first.object.uri, elements: [], declarations: [], units: [] }),
    description,
    'application/json',
    key,
  );
  return { ...first, changes, object: { ...first.object, uri, description, units: 0 }, units: [], candidates: [] };
}

/** A source code plugin's code, read by its name alone (GetEnhancementImpl under `enhoxhh`). */
async function readHook(name, key) {
  const read = await call('GetEnhancementImpl', { enhancement_name: name, enhancement_spot: 'enhoxhh' }, key);
  return typeof read.source_code === 'string' ? read.source_code : undefined;
}


const results = [];
let development;

/** Reads `objects`, each whole: the read ones; one that fails is a gap, and the others are read. */
async function readWhole(objects) {
  const read = await readEach(objects, () => true, async (object, key, before, keys) => {
    try {
      return { item: object, depth: 0, ...(await readObject(object, key, false, before, keys)) };
    } catch (error) {
      return { item: object, failed: String(error?.message ?? error) };
    }
  });
  for (const { item, failed } of read) {
    if (failed === undefined) continue;
    walkGaps.push({ object_type: item.type, object_name: item.name, code: 'read_failed', message: failed });
  }
  return read.filter((each) => each.failed === undefined);
}

/**
 * The enhancements of `read`, the corpus read so far: the plug-ins in its
 * sources, the development's others, and those in the classes these are
 * implemented by. Such a class `read` holds as an outline alone takes the
 * outline's place, read whole.
 */
async function enhancementsOf(read) {
  const held = await developmentEnhancements();
  const found = await readEnhancements(hostsOf(read), held);
  const others = await listEnhancements(
    new Set(found.map((each) => each.item.name)),
    new Set([...read.filter((each) => each.boundary !== true), ...found].map((each) => objectKey(each.item))),
    namesOf(read),
    held,
  );
  const places = new Map(read.flatMap((each, at) => (each.boundary === true && each.kind === undefined ? [[objectKey(each.item), at]] : [])));
  const added = [];
  for (const each of others) {
    const at = each.kind === undefined ? places.get(objectKey(each.item)) : undefined;
    if (at === undefined) added.push(each);
    else read[at] = { ...each, item: read[at].item, depth: read[at].depth };
  }
  return [...found, ...added, ...(await readEnhancements(hostsOf(others), held, found))];
}

/** The hops read. */
const byDepth = [];
const unresolved = [];
const walkGaps = [];

if (args.root !== undefined) {
  const type = String(args.root.type).toUpperCase();
  const name = String(args.root.name).toUpperCase();
  let root;
  if (type === 'FUNC' || type === 'FUGR/FF') {
    const [found] = await resolveAll([{ how: 'function', name }]);
    if (found?.failed !== undefined) throw new Error(`${name}: ${found.failed}`);
    root = found?.target;
    if (root === undefined) throw new Error(`${name}: no function module of that name was found`);
  } else {
    const code = READ_TYPES[type] ?? type;
    if (!READ_CODES.has(code)) {
      throw new Error(`${name}: type ${args.root.type} is not one the corpus starts from (CLAS, INTF, PROG, FUGR, FUNC)`);
    }
    root = { type: code, name };
  }
  if (root.package === undefined) {
    const found = await packagesOf([root]);
    const known = found.get(objectKey(root));
    if (known !== undefined) root = { ...root, package: known };
  }
  development = await developmentArg(root);
  const rootKey = objectKey(root);
  /**
   * A standard root with no development of its own (no package, no
   * namespace): what it calls is what explaining it needs, so the objects
   * the root calls are read whole too — and not followed: what they call is
   * not read. Its logical database is read whole and followed one step, as
   * any root's: what it calls is one step outside, as outlines.
   */
  const standardRoot =
    args.development === undefined && development.packages.size === 0 && development.namespace === undefined;
  /** Whether an object outside the development is read whole with the root: its logical database, and for a standard root what the root calls. */
  const ownOfRoot = (object) =>
    object.via?.from === rootKey && (object.via.kind === 'logical-database' || standardRoot);
  /** Whether an object read with the root is followed: its logical database only. */
  const followed = (object) => object.via?.kind === 'logical-database';
  const visited = new Set();
  const resolutions = new Map();
  let level = [{ ...root, via: null }];
  for (let depth = 0; level.length > 0; depth += 1) {
    for (const object of level) visited.add(objectKey(object));
    // The packages of this hop's objects not yet known, in one batch; then
    // each object inside the development or one step outside it.
    const missing = level.filter((object) => object.package === undefined);
    if (missing.length > 0) {
      const found = await packagesOf(missing);
      level = level.map((object) =>
        object.package === undefined ? { ...object, package: found.get(objectKey(object)) ?? null } : object,
      );
    }
    const follow = depthLimit === undefined || depth < depthLimit;
    const developedAt = (object) => depth === 0 || inside(development, object);
    const whole = (object) => developedAt(object) || ownOfRoot(object);
    const read = await readEach(level, whole, async (object, key, before, keys) => {
      const developed = developedAt(object);
      // The root's logical database outside the development (and, for a
      // standard root, what the root calls) is read whole with the root, and
      // stays outside it (`own`).
      const own = !developed && ownOfRoot(object);
      try {
        return developed || own
          ? { item: object, depth, boundary: false, ...(own ? { own } : {}), ...(await readObject(object, key, follow && (!own || followed(object)), before, keys)) }
          : { item: object, depth, boundary: true, ...(await readBoundary(object, key)) };
      } catch (error) {
        return { item: object, depth, failed: String(error?.message ?? error) };
      }
    });
    for (const each of read) {
      if (each.failed === undefined) continue;
      walkGaps.push({
        object_type: each.item.type,
        object_name: each.item.name,
        code: 'read_failed',
        message: each.failed,
      });
    }
    const done = read.filter((each) => each.failed === undefined);
    results.push(...done);
    byDepth.push(depth);
    if (!follow) break;
    const next = new Map();
    const reach = (target, via) => {
      const id = objectKey(target);
      if (!visited.has(id) && !next.has(id)) next.set(id, { ...target, via });
    };
    const searches = new Map();
    for (const each of done) {
      const from = objectKey(each.item);
      for (const ref of each.refs) {
        const target = targetOf(ref);
        if (target === undefined) continue;
        const via = { from, kind: ref.kind, name: ref.name };
        if (target.resolve === undefined) reach(target, via);
        else {
          const id = `${target.resolve} ${ref.name}`;
          if (!searches.has(id)) searches.set(id, { how: target.resolve, name: ref.name, via });
        }
      }
    }
    const pending = [...searches.values()].filter((search) => !resolutions.has(`${search.how} ${search.name}`));
    const answers = await resolveAll(pending);
    for (const answer of answers) {
      const id = `${answer.wanted.how} ${answer.wanted.name}`;
      if (answer.failed !== undefined) {
        walkGaps.push({ name: answer.wanted.name, code: 'search_failed', message: answer.failed });
        resolutions.set(id, null);
      } else {
        resolutions.set(id, answer.target ?? null);
      }
    }
    for (const search of searches.values()) {
      const target = resolutions.get(`${search.how} ${search.name}`);
      if (target) reach(target, search.via);
      else if (!unresolved.some((each) => each.name === search.name && each.kind === search.via.kind)) {
        unresolved.push({ name: search.name, kind: search.via.kind, from: search.via.from });
      }
    }
    level = [...next.values()];
  }
  // What the development changes in standard objects: its modifications,
  // read by their marks, and its enhancement implementations.
  results.push(...(await readModifications(results)));
  results.push(...(await enhancementsOf(results)));
} else if (args.development !== undefined) {
  // The development's own objects of code, then what it changes in
  // standard objects: its modifications and its enhancements, unread.
  development = await developmentFrom(String(args.development));
  if (args.name === undefined && development.name !== undefined) corpus = development.name;
  for (const member of development.members) {
    if (member.kind !== 'own') continue;
    if (READ_CODES.has(member.object_type)) {
      objects.push({ type: member.object_type, name: member.object_name, ...(member.package ? { package: member.package } : {}) });
    } else {
      notRead.push({ type: member.object_type, name: member.object_name, reason: 'no units of code read for this type' });
    }
  }
  results.push(...(await readWhole(objects)));
  results.push(...(await readModifications(results)));
  results.push(...(await enhancementsOf(results)));
} else {
  results.push(...(await readWhole(objects)));
  results.push(...(await enhancementsOf(results)));
}

// Every object's package: the package listing's, a search hit's, else one
// search for the rest (core: one DescribeByList).
const missing = results.filter((each) => each.item.package === undefined && (each.inside === undefined || each.inside === true)).map((each) => each.item);
const looked = missing.length === 0 ? new Map() : await packagesOf(missing);

const units = results.flatMap((each) => each.units);
/** `gaps`, each once: a gap carried on from a resource may be found again here. */
const distinctGaps = (gaps) => [...new Map(gaps.map((gap) => [JSON.stringify(gap), gap])).values()];
const gaps = distinctGaps([...scopeGaps, ...results.flatMap((each) => each.gaps), ...walkGaps, ...developmentGaps, ...modificationGaps]);
const candidates = results.flatMap((each) => each.candidates);

/** The objects that hold the code of the development's modifications in their own units. */
const modifiedHosts = new Set(results.flatMap((each) => (each.modifications ?? []).flatMap((block) => block.held_by.map(({ unit }) => unit.slice(0, unit.indexOf(' / '))))));
/** Whether an object is the development's: the root asked for too, but a standard one the development modifies is not, its marked lines are. */
function isOwn(each) {
  if (each.inside !== undefined) return each.inside;
  if (each.boundary === true || each.own === true) return false;
  return each.depth !== 0 || development === undefined || args.root === undefined || !modifiedHosts.has(`${each.item.type.slice(0, 4)} ${each.item.name}`) || inside(development, each.item);
}

const candidatesUri = await write(
  JSON.stringify({ corpus, candidates }),
  `${corpus} / dynamic call candidates`,
  'application/json',
  0,
);

const resources = written.length;
const ROOT_TYPES = { ...READ_TYPES, FUNC: 'FUGR/FF' };
/** The short text of the root as it was asked for: a function module's its own, not its group's. */
const rootText =
  args.root === undefined
    ? undefined
    : shortTexts.get(`${ROOT_TYPES[String(args.root.type).toUpperCase()] ?? String(args.root.type).toUpperCase()} ${String(args.root.name).toUpperCase()}`);
const indexUri = await write(
  JSON.stringify({
    corpus,
    scope:
      args.root !== undefined
        ? { root: { type: String(args.root.type).toUpperCase(), name: String(args.root.name).toUpperCase(), ...(rootText === undefined ? {} : { short_text: rootText }) }, depth: depthLimit ?? null }
        : args.development !== undefined
          ? { development: String(args.development) }
          : args.transport !== undefined
          ? { transport: String(args.transport).toUpperCase() }
          : args.package !== undefined
          ? { package: String(args.package).toUpperCase(), subpackages: args.subpackages === true }
          : { objects: objects.map((object) => ({ type: object.type, name: object.name })) },
    objects: results.map((each) => ({
      ...each.object,
      depth: each.depth,
      package: each.item.package ?? looked.get(objectKey(each.item)) ?? null,
      in_development: isOwn(each),
      boundary: each.boundary === true,
      ...(each.kind === undefined ? {} : { kind: each.kind, changes: each.changes }),
      ...(each.modifications === undefined ? {} : { modifications: each.modifications }),
      ...(each.implementation === undefined ? {} : { implementation: each.implementation }),
      ...(args.root !== undefined ? { via: each.item.via } : {}),
    })),
    ...(args.root !== undefined
      ? { development: developmentEntry(development), by_depth: byDepth.map((depth) => {
          const at = results.filter((each) => each.depth === depth);
          return { depth, objects: at.length, units: at.reduce((sum, each) => sum + each.units.length, 0), boundary: at.filter((each) => each.boundary).length };
        }), not_followed: unresolved }
      : args.development !== undefined
        ? { development: developmentEntry(development) }
        : {}),
    ...(development !== undefined ? { markers, dropped_requests: droppedRequests } : {}),
    ...(elsewhere.size === 0 ? {} : { changes_elsewhere: [...elsewhere.values()] }),
    candidates_uri: candidatesUri,
    unread: notRead,
    gaps,
  }),
  `${corpus} / corpus index`,
  'application/json',
  0,
);

// The overview: a table of contents of the corpus, small enough to read
// whole — each object by its role, with the URI of its own resource and one
// line on what it holds — so one object's code is one read of a known URI,
// not a scan of the index.
const ROLES_BY_TYPE = { 'FUGR/F': 'function group', 'CLAS/OC': 'class', 'INTF/OI': 'interface', 'PROG/P': 'program' };
function roleOf(each) {
  if (each.kind === 'enhancement' && each.inside === false) return 'foreign-enhancement';
  if (each.kind !== undefined) return each.kind;
  if (args.root === undefined) return 'object';
  if (each.depth === 0) return 'root';
  if (each.item.via?.kind === 'logical-database' && each.depth === 1) return 'logical database';
  if (each.own === true) return `${ROLES_BY_TYPE[each.item.type] ?? 'object'} called`;
  if (each.boundary !== true) return 'own';
  return `${ROLES_BY_TYPE[each.item.type] ?? 'object'} outside`;
}
/**
 * An include's name from the address a segment names (…/<name>/source/main),
 * a function group's main program SAPL<group>; else the address as it is.
 */
function includeName(address) {
  const parts = String(address).split('/');
  const at = parts.lastIndexOf('source');
  if (at < 1) return String(address);
  const name = decodeURIComponent(parts[at - 1]).toUpperCase();
  if (parts[at - 2] !== 'groups') return name;
  const cut = name.lastIndexOf('/') + 1;
  return `${name.slice(0, cut)}SAPL${name.slice(cut)}`;
}
/** The includes an object's units are read from, by name, in their order. */
const includesOf = (each) => [
  ...new Set(each.units.flatMap((unit) => (unit.segments ?? []).map((segment) => includeName(segment.include)))),
];
function holdsOf(each) {
  const via = each.item.via;
  const reached = via ? `, from ${via.from.slice(via.from.indexOf(' ') + 1)} by ${via.kind} ${via.name}` : '';
  if (each.boundary === true && each.kind === undefined) return `outline only${reached}`;
  const elsewhere = (each.modifications ?? []).filter((block) => block.held_by.some(({ unit }) => !each.units.some((own) => own.unit === unit))).length;
  return `${each.object.units} units${elsewhere === 0 ? '' : `, ${elsewhere} modifications in units of the source read whole`}${reached}`;
}
/** The roles whose includes the overview names: the root's own code; a called object's are in its resource. */
const INCLUDES_SHOWN = new Set(['root', 'logical database', 'own', 'object']);
const overviewEntries = results.map((each) => {
  const role = roleOf(each);
  const includes = INCLUDES_SHOWN.has(role) ? includesOf(each) : [];
  return {
    role,
    object: `${each.object.object_type} ${each.object.object_name}`,
    uri: each.object.uri,
    holds: holdsOf(each),
    ...(includes.length > 1 ? { includes } : {}),
  };
});
const roleCounts = {};
for (const entry of overviewEntries) roleCounts[entry.role] = (roleCounts[entry.role] ?? 0) + 1;
const overviewUri = await write(
  JSON.stringify({ corpus, index_uri: indexUri, candidates_uri: candidatesUri, roles: roleCounts, objects: overviewEntries }),
  `${corpus} / corpus overview: the objects by role, each with the URI of its resource`,
  'application/json',
  0,
);
const rootEntry = overviewEntries.find((entry) => entry.role === 'root');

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

// The answer: what was not read first, then the counts, the resources with
// a line on each and the next steps with their arguments ready; beside them
// the objects by role (README, "What a script answers").
const unread = unreadInAnswer(gaps);
return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    index_uri: indexUri,
    overview_uri: overviewUri,
    candidates_uri: candidatesUri,
    objects: results.length,
    units: units.length,
    // The resources the index lists: one per unit, one per object, and the candidates.
    written: resources,
    candidates: candidates.length,
    gaps: gaps.length,
    objects_unread: notRead.length,
    routes: args.development === undefined ? ['adt'] : ['adt', 'library'],
    resources: [
      {
        uri: overviewUri,
        holds: `the corpus overview, small: the ${results.length} objects by role (${Object.entries(roleCounts).map(([role, count]) => `${count} ${role}`).join(', ')}), each with the URI of its own resource — its outline and its units, each unit with the URI of its full code`,
      },
      {
        uri: indexUri,
        holds: `the corpus index, the whole record: every object with its package, hop and units, every unit with its include and lines${args.root !== undefined ? ', the development and the objects read at each hop' : ''}; ${gaps.length} gaps, ${notRead.length} not read`,
      },
      {
        uri: candidatesUri,
        holds: `${candidates.length} dynamic call candidates: calls whose target is known only at run time, each with its unit and line`,
      },
    ],
    next: [
      {
        read: overviewUri,
        for: 'what is in the corpus: each object by role with the URI of its resource; read one object from there, not the whole index',
      },
      ...(rootEntry !== undefined
        ? [{ read: rootEntry.uri, for: `the root ${rootEntry.object}: its outline and its units, each with the URI of its full code` }]
        : []),
      {
        run: `${LIBRARY}excerpt.js`,
        args: { index: indexUri, take: [{ pattern: '<a text the lines hold>' }] },
        for: 'the lines that hold a name or a text, each with its unit, include and line — to find a thing without reading the code whole',
      },
      {
        run: `${LIBRARY}call-graph.js`,
        args: { index: indexUri },
        for: 'which unit calls which; for who calls one unit, filter the graph’s edges by `to` inside a script instead of reading it whole',
      },
      { run: `${LIBRARY}dependency-graph.js`, args: { index: indexUri }, for: 'which object uses which' },
      { run: `${LIBRARY}where-used.js`, args: { index: indexUri }, for: 'what uses the corpus objects' },
    ],
  },
  data: { objects: overviewEntries },
};

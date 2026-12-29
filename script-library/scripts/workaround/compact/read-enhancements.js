/**
 * @script read-enhancements
 * @description Reads the implementations of BAdIs and customer exits, which ADT does not list:
 * for each its spot, interface, implementations with their classes and whether each is active; stores each in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads the implementations of enhancements, which ADT lists for none of them: each one by ADT first, then what only SAP's tables hold by the SQL read, else by a temporary helper class; route names the last way taken. adt: a new BAdI's definition found by its exact name, its spot and interface read, the interface's where-used list naming its enhancement implementations, each read for its implementations, classes and active state; a classic BAdI's interface IF_EX_<name> (SAP's convention) and the classes its where-used list names, SAP's proxy left out; a customer exit's function, its group and the code of the includes it names, and on every route, where the index read gives it no caller, its calls in its program's source (HandlerSearch search_source: the program, or a SAPL program's function group, with every include its source names, for CALL CUSTOMER-FUNCTION '<number>', which the cross-reference index does not always record, measured on premise; one search per program, reading each of its includes, so a large program takes minutes). sql (--enable-data-tools) adds what only the tables hold: for a new BAdI BADI_MAIN (single use, default class), and where ADT could not read it BADI_SPOT and BADI_IMPL (its active implementations); for a classic BAdI SXS_ATTR, SXS_INTER and SXC_EXIT, SXC_ATTR, SXC_CLASS; for a customer exit function MODSAP, MODACT and MODATTR, and who calls it from SAP's cross-reference index (CROSS, type F: CALL FUNCTION and CALL CUSTOMER-FUNCTION) with the programs of each calling include (D010INC). helper-class (--allow-workaround, no SQL read): the same tables read by a temporary helper class in the package and under the name the server gives, deleted at the end, also when a step failed. adt alone (neither): what only the tables hold (a customer exit's callers included) is a named gap. Takes the names, or the enhancement_calls table of a code-facts run. Creates nothing but the helper class.",
 *   "properties": {
 *     "badis": {"type": "array", "items": {"type": ["string", "object"]}, "description": "With badis: new BAdIs (BAdI definitions of an enhancement spot), each its name, or { name, interface?, spot? } where the interface or the spot is known: a value given is used as it is."},
 *     "classic": {"type": "array", "items": {"type": ["string", "object"]}, "description": "With classic: classic BAdIs (BAdI definitions of SE18 of old), each its name, or { name, interface? } where the interface is known."},
 *     "functions": {"type": "array", "items": {"type": "string"}, "description": "With functions: customer exit function modules (EXIT_<program>_<number>) by name."},
 *     "facts": {"type": "string", "description": "With facts: the URI of the enhancement_calls table a code-facts run stored; each BAdI named there, new or classic, with its interface where the row has it, and each customer function (EXIT_<program>_<number>) is read."}
 *   },
 *   "anyOf": [{"required": ["badis"]}, {"required": ["classic"]}, {"required": ["functions"]}, {"required": ["facts"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { route, badis: [{ badi, spot?, interface?, single_use?, default_class?, implementations: [{ implementation, enhancement, class?, default?, active? }] }], classic: [{ badi, interface?, interface_by?, multiple_use?, filter_type?, internal?, migrated_to?, implementations?: [{ implementation, class?, active }], classes?: [], example_classes?: [] }], functions: [{ function, enhancement?, projects?: [{ project, status, active }], callers?: [{ include, programs }], function_group?, includes?: [{ include, lines?, created? }] }], absent?, gaps?, incomplete?, class_name?, deleted?, delete_failed? }: route adt, sql or helper-class, the last way taken, as said in the input; each enhancement asked for that SAP knows, with its implementations, none where none is there. A new BAdI's implementations, classes and active state are ADT's; where ADT could not read the BAdI, those BADI_IMPL holds, all active, its inactive ones a gap. On sql and helper-class: a classic one's implementations, each active as SXC_ATTR has it, beside the classes its interface's where-used list names where the tables give the same interface; a project is active where MODATTR has status A; a customer exit's callers are each include whose code calls it (CALL FUNCTION, CALL CUSTOMER-FUNCTION), with the programs that include it (a main program, a function group's SAPL program, a class pool), the include itself where no program includes it, a call by a name held in a variable left out as the index leaves it out, beside its group and includes as ADT reads them; on every route, where the index read gives it no caller, each include of its program whose source calls it by CALL CUSTOMER-FUNCTION is its caller, with that program. On adt alone: a classic one's classes those its interface's where-used list names, SAP's proxy CL_EX_ left out — its implementing classes, SAP's example class CL_EXM_IM_ also named in example_classes, and any class that uses it —, interface_by convention where the interface was taken as IF_EX_<name>; a customer exit's group and the code of each include its function names, created false for one never created; what only the tables hold (single use, default class, a classic implementation, its activity and whether it uses SAP's example class, the SAP enhancement, project and CALL FUNCTION callers of a customer exit) is a gap. absent names each name SAP knows nothing of; gaps names each thing not known, { target, code, message }; incomplete is there only when a read served fewer rows or usages than SAP counts, or a source search was refused or left a source unread, a line for each such read, and the result is then not all there is; class_name the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name. It is stored unit by unit, each enhancement a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with HandlerResource read; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "route": {"enum": ["sql", "helper-class", "adt"]},
 *     "absent": {"type": "array"},
 *     "gaps": {"type": "array"},
 *     "incomplete": {"type": "array"},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored", "route"]
 * }
 * @purpose Reads the implementations of BAdIs and customer exits: new and classic BAdIs, their classes, and the exits, projects and callers of customer exits.
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @calls [HandlerGetData]
 * @calls HandlerRead ENHANCEMENT_IMPLEMENTATION
 * @calls HandlerSearch search_object
 * @calls HandlerRead ENHANCEMENT_SPOT
 * @calls HandlerSearch where_used
 * @calls HandlerSearch search_source
 * @calls HandlerRead FUNCTION_MODULE
 * @calls HandlerRead INCLUDE
 * @calls HandlerResource read
 * @calls HandlerResource write
 * @route adt: tool HandlerRead, tool HandlerSearch
 * @route sql: tool HandlerGetData
 * @route helper-class: temporary-class
 * @kind onprem
 * @tables BADI_IMPL, BADI_MAIN, BADI_SPOT, CROSS, D010INC, MODACT, MODATTR, MODSAP, SXC_ATTR, SXC_CLASS, SXC_EXIT, SXS_ATTR, SXS_INTER
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-enhancements';

/** The units the result is stored in: one enhancement, each. */
const UNITS = {
  badis: {
    list: true,
    unit: (badi) => `BAdI ${badi.badi}`,
    holds: (badi) => `the BAdI ${badi.badi}${badi.spot === undefined ? '' : ` of the spot ${badi.spot}`}: ${badi.implementations.length} implementations`,
  },
  classic: {
    list: true,
    unit: (badi) => `classic BAdI ${badi.badi}`,
    holds: (badi) => `the classic BAdI ${badi.badi}: ${badi.implementations === undefined ? `${badi.classes.length} classes` : `${badi.implementations.length} implementations`}`,
  },
  functions: {
    list: true,
    unit: (exit) => `FUNC ${exit.function}`,
    holds: (exit) => `the customer exit ${exit.function}${exit.enhancement === undefined ? '' : ` of ${exit.enhancement}`}: ${exit.projects === undefined ? `${exit.includes.length} includes` : `${exit.projects.length} projects, ${exit.callers.length} calling includes`}`,
  },
};


/**
 * The answer (the library README, "What a script answers"): the result
 * stored unit by unit, each unit of `UNITS` (a member of a list field, or a
 * whole field) a session resource of its own, so a broad read is never
 * refused whole by the store's bound of one resource; and an index of the
 * units, each with its resource's URI and a line saying what it holds. The
 * model is answered the index, the counts and the run's facts (its route,
 * the helper class). A unit the store refuses alone is named in `refused`
 * with the store's words, and the others are stored; an index the store
 * refuses whole is stored in halves until each part is taken.
 */
async function stored(result) {
  const facts = {};
  const counts = {};
  const units = [];
  for (const [field, value] of Object.entries(result)) {
    const kind = UNITS[field];
    if (kind === undefined) {
      if (value !== undefined) facts[field] = value;
    } else if (kind.list) {
      counts[field] = value.length;
      for (const member of value) units.push({ of: field, unit: kind.unit(member), holds: kind.holds(member), value: member });
    } else if (value !== undefined) {
      units.push({ of: field, unit: kind.unit(value), holds: kind.holds(value), value });
    }
  }
  const entries = new Array(units.length);
  let next = 0;
  const lane = async (key) => {
    while (next < units.length) {
      const at = next;
      next += 1;
      const unit = units[at];
      const written = await writeResource(JSON.stringify(unit.value), `${SCRIPT} / ${unit.holds}`, key);
      entries[at] = { of: unit.of, unit: unit.unit, holds: unit.holds, ...written };
    }
  };
  const lanes = [];
  for (let key = 0; key < Math.min(mcp.parallelCalls, units.length); key += 1) lanes.push(lane(key));
  await Promise.all(lanes);
  const refused = entries.filter((entry) => entry.refused !== undefined).map((entry) => ({ of: entry.of, unit: entry.unit, refused: entry.refused }));
  const parts = await indexParts(entries, { script: SCRIPT, ...facts, counts });
  return {
    ...facts,
    counts,
    stored: entries.length - refused.length,
    ...(refused.length > 0 ? { refused } : {}),
    stored_in: `Stored in ${entries.length - refused.length + parts.length} resources of this session; read ${parts[0].uri} first.`,
    resources: parts,
    next: parts.map((part) => ({ read: part.uri, for: `the units it lists, each with the URI of the resource holding it: read the ones you need with HandlerResource read` })),
  };
}

/**
 * Writes the index of `entries` with `head` as one resource, or, when the
 * store refuses it whole, its two halves the same way: the parts in order,
 * each `{ uri, holds }`. A single entry the store refuses is an error.
 */
async function indexParts(entries, head, first = 0) {
  const last = first + entries.length;
  const span = entries.length === 0 ? 'no unit' : `units ${first + 1} to ${last}`;
  const holds = `the index of ${SCRIPT}'s result, ${span}: each unit with what it holds and the URI of its resource, or why the store refused it`;
  const written = await writeResource(JSON.stringify({ ...head, first: first + 1, last, units: entries }), `${SCRIPT} / ${holds}`, 0);
  if (written.uri !== undefined) return [{ uri: written.uri, holds }];
  if (entries.length < 2) throw new Error(`HandlerResource write refused the index of ${SCRIPT}'s result: ${written.refused}`);
  const half = Math.ceil(entries.length / 2);
  return [...(await indexParts(entries.slice(0, half), head, first)), ...(await indexParts(entries.slice(half), head, first + half))];
}

/**
 * Writes `text` as a session resource: `{ uri }`, or `{ refused }` with the
 * store's words when the store refuses it for its bound of one resource
 * (`resource_too_large`, the consumer's to raise). Any other refusal is an
 * error.
 */
async function writeResource(text, description, key) {
  const answer = await mcp.call('HandlerResource', { action: 'write', kind: 'transfer', text, description, mime_type: 'application/json' }, { session: key });
  const words = answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
  if (!answer.isError) return { uri: JSON.parse(words).uri };
  const refusal = words.startsWith('{') ? JSON.parse(words) : undefined;
  if (refusal?.error === 'resource_too_large') return { refused: String(refusal.message ?? refusal.error) };
  throw new Error(`HandlerResource write: ${words}`);
}

/** `text` on one line: its line breaks as blanks. */
function oneLine(text) {
  return String(text).split('\r').join(' ').split('\n').join(' ');
}


/** Whether `text` holds only upper-case letters, digits, `_`, `/` and `$`, at most `most`, and is not empty. */
function plainName(text, most) {
  if (text === '' || text.length > most) return false;
  for (const character of text) {
    const letter = character >= 'A' && character <= 'Z';
    const digit = character >= '0' && character <= '9';
    if (!letter && !digit && character !== '_' && character !== '/' && character !== '$') return false;
  }
  return true;
}

/** A name of an argument checked: upper case, plain, at most `most`; else an error naming where it stands. */
function checkedName(value, most, where, what) {
  const name = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!plainName(name, most)) throw new Error(`${where} must be ${what}: letters, digits, _, / and $, at most ${most}`);
  return name;
}

/**
 * The BAdIs of one list argument, each { name, interface?, spot? }, once by
 * name: an item is a name, or an object with the name and what is known.
 */
function badisOf(field, most, what) {
  const found = [];
  for (const [at, item] of (args[field] ?? []).entries()) {
    const given = typeof item === 'object' && item !== null ? item : { name: item };
    const badi = { name: checkedName(given.name, most, `${field}[${at}]`, what) };
    if (given.interface !== undefined) badi.interface = checkedName(given.interface, 30, `${field}[${at}].interface`, 'an interface name');
    if (given.spot !== undefined) badi.spot = checkedName(given.spot, 30, `${field}[${at}].spot`, 'an enhancement spot name');
    if (!found.some((each) => each.name === badi.name)) found.push(badi);
  }
  return found;
}

if (['badis', 'classic', 'functions', 'facts'].every((field) => args[field] === undefined)) throw new Error('give badis, classic, functions or facts');
const badis = badisOf('badis', 30, 'a BAdI name');
const classic = badisOf('classic', 20, 'a classic BAdI name');
const functions = [];
for (const [at, each] of (args.functions ?? []).entries()) {
  const name = checkedName(each, 30, `functions[${at}]`, 'a function module name');
  if (!functions.includes(name)) functions.push(name);
}
const factsUri = args.facts === undefined ? undefined : String(args.facts);
if (factsUri !== undefined && !factsUri.startsWith('mcp-abap://')) throw new Error('facts must be the URI of a code-facts table (mcp-abap://…)');

/**
 * Where and under which name a temporary helper class may be created: the
 * server's rule (`--allow-workaround`), as `mcp.temporaryObjects`
 * tells it. Without the permission no class is created.
 */
const temporary = mcp.temporaryObjects;

/** The way through a temporary helper class, as a lacking read names it. */
const HELPER_WAY = 'a temporary helper class (start the server with --allow-workaround)';

/** The error of a read with no way here: what it needs, and each way it could take. */
function lacking(need, ways) {
  return new Error(`${need}: this read needs ${ways.join(', or ')}; none is there, so nothing was read and nothing was created`);
}

/** The run's bound of calls in flight: the session keys its reads spread over. */
const parallel = mcp.parallelCalls;

// ---- calls -----------------------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer: its structured data, else its text as JSON (or the text). Throws on an error. */
async function call(tool, input, key) {
  const answer = await mcp.call(tool, input, { session: key ?? 0 });
  if (answer.isError) throw new Error(`${tool}: ${textOf(answer)}`);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    if (structured.kind !== 'answer') throw new Error(`${tool}: ${JSON.stringify(structured.errors ?? structured)}`);
    return structured.data;
  }
  const text = textOf(answer);
  return text.startsWith('{') ? JSON.parse(text) : { output: text };
}

/** The largest row count SAP's SQL read accepts. */
const MOST_ROWS = 2147483646;

/** What an SQL read answered: its rows and the count SAP gave, or, where it answered no table, the words of the refusal. */
function tableOf(answer) {
  const text = textOf(answer);
  const refused = (words) => ({ refused: words.split('\n').join(' ').trim() });
  if (answer.isError) return refused(text);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    return structured.kind === 'answer' ? structured.data : refused(JSON.stringify(structured.errors ?? structured));
  }
  return text.startsWith('{') ? JSON.parse(text) : refused(text);
}

/**
 * The rows of an SQL read, or `refused` with the words where the server
 * serves no SQL read or its first answer is an error. It asks for `expected`
 * rows and, when there are more than came, reads once more for all of them.
 * What came is kept: a later read that is refused or brings fewer rows
 * takes nothing away, and a count SAP gave holds whatever a later read
 * counts. The rows are all there are only when a read shows it; where none
 * does, `incomplete` says so, `what` naming what was read.
 */
async function sqlRows(sql, expected, key, what) {
  let rows = Math.min(Math.max(1, expected), MOST_ROWS);
  let highest;
  let best;
  for (;;) {
    const answer = await mcp.call('HandlerGetData', { sql_query: sql, max_rows: rows, detail: 'medium' }, { session: key ?? 0 });
    const table = tableOf(answer);
    if (table.refused !== undefined && best === undefined) return { refused: `${what}: the read was refused: ${table.refused}` };
    const listed = table.rows ?? [];
    const fewer = best !== undefined && listed.length < best.length;
    if (!fewer) best = listed;
    if (typeof table.total_rows === 'number') highest = Math.max(table.total_rows, highest ?? 0);
    const shown = table.refused === undefined && !fewer && (highest === undefined ? listed.length < rows : highest <= listed.length);
    if (shown || highest === best.length) return { rows: best };
    const all = Math.min(highest ?? rows * 2, MOST_ROWS);
    if (table.refused !== undefined || fewer || all <= rows) {
      const of = highest > best.length ? `${best.length} of the ${highest} rows SAP counts were read` : `only the first ${best.length} rows were read`;
      const refusal = table.refused === undefined ? '' : `; the read of the rest was refused: ${table.refused}`;
      return { rows: best, incomplete: `${what}: ${of}${refusal}` };
    }
    rows = all;
  }
}

/** A field of an SQL row, as text without its trailing blanks. */
function cell(row, name) {
  return String(row?.[name] ?? row?.[name.toLowerCase()] ?? '').trimEnd();
}

// ---- the helper class --------------------------------------------------------

/** A helper class name that says what it is, unlikely to meet another's: 8 hex digits. */
function helperName(kind) {
  let suffix = '';
  for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
  return `${temporary.prefix}${kind}_${suffix}`;
}

/**
 * Creates the class `className` with `source` (written under the lock it
 * takes and releases), activates and runs it, and hands its console output
 * to `read`; releases a lock still held and deletes the class at the end,
 * also when a step failed. It answers what `read` made of the output and
 * the facts of the class: its name and whether it was deleted, with the
 * words of a deletion that failed. A failed step is an error, which says
 * whether the class was deleted, and names it when it was not.
 */
async function inHelperClass(className, source, description, read) {
  if (!temporary.allowed) throw lacking(SCRIPT, [HELPER_WAY]);
  let created = false;
  let failure;
  let result;
  let lockHandle;
  try {
    await call('HandlerWrite', { action: 'create', object_type: 'CLASS', object_name: className, package_name: temporary.package, description });
    created = true;
    const locked = await call('HandlerWrite', { action: 'lock', object_type: 'CLASS', object_name: className });
    lockHandle = locked.lock_handle;
    await call('HandlerWrite', { action: 'update', object_type: 'CLASS', object_name: className, source_code: source, lock_handle: lockHandle });
    await call('HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: lockHandle });
    lockHandle = undefined;
    await call('HandlerWrite', { action: 'activate', object_type: 'CLASS', object_name: className });
    const ran = await call('HandlerRun', { action: 'run', object_type: 'CLASS', object_name: className });
    result = read(String(ran.output ?? ''));
  } catch (error) {
    failure = error;
  }
  // A lock still held is released before the class is deleted.
  if (lockHandle !== undefined) {
    try {
      await call('HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: lockHandle });
    } catch {
      // The delete below says whether the class could go.
    }
  }
  // The class goes, whatever happened above.
  let deleteFailure;
  if (created) {
    try {
      await call('HandlerWrite', { action: 'delete', object_type: 'CLASS', object_name: className });
    } catch (error) {
      deleteFailure = error;
    }
  }
  if (failure !== undefined) {
    const left = deleteFailure === undefined ? (created ? `; the helper class ${className} was deleted` : '') : `; the helper class ${className} could not be deleted: ${deleteFailure?.message ?? deleteFailure}`;
    throw new Error(`${failure?.message ?? failure}${left}`);
  }
  return { result, helper: { class_name: className, ...deletion(deleteFailure) } };
}

/** What became of the helper class, as the answer says it: deleted, or left with the words of the deletion that failed. */
function deletion(failure) {
  return failure === undefined ? { deleted: true } : { deleted: false, delete_failed: String(failure?.message ?? failure) };
}

// ---- the ADT tools -----------------------------------------------------------

/** Each ADT read the script makes: the tool and its input. */
const TOOL = {
  metadata: (name) => ['HandlerRead', { object_type: 'ENHANCEMENT_IMPLEMENTATION', object_name: name, part: 'metadata' }],
  definition: (name) => ['HandlerSearch', { action: 'search_object', query: name, object_type: 'ENHS/XB', detail: 'full' }],
  spot: (name) => ['HandlerRead', { object_type: 'ENHANCEMENT_SPOT', object_name: name }],
  whereUsed: (type, name) => ['HandlerSearch', { action: 'where_used', objects: [{ object_type: type, object_name: name }], detail: 'full' }],
  functionModule: (name) => ['HandlerRead', { object_type: 'FUNCTION_MODULE', object_name: name }],
  include: (name) => ['HandlerRead', { object_type: 'INCLUDE', object_name: name }],
  sourceSearch: (query, target) => ['HandlerSearch', { action: 'search_source', query, source_objects: [{ object_adt_type: target.object_type, object_name: target.object_name }], exclude_comments: true, answer: 'snippets', detail: 'medium' }],
};

/** Runs `work(item, key)` over `items` on the keys 0..parallel-1; the results in the items' order. */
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
  for (let key = 0; key < Math.min(parallel, items.length); key += 1) lanes.push(lane(key));
  await Promise.all(lanes);
  return results;
}

/** What a read answered, or the words of its failure: { read } or { failed }. */
async function settled(work) {
  try {
    return { read: await work() };
  } catch (error) {
    return { failed: String(error?.message ?? error) };
  }
}

const gaps = [];
const short = [];

// ---- what is asked for ---------------------------------------------------------

/** `text` as a literal of SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** A list of values as SQL writes it. */
const listOf = (values) => values.map(literal).join(', ');

/** Adds the BAdI `name` to `list` once, where it is a plain name of at most `most`, with its interface where it is known. */
function addBadi(list, name, most, known) {
  const upper = String(name ?? '')
    .trim()
    .toUpperCase();
  if (!plainName(upper, most) || list.some((each) => each.name === upper)) return;
  const own = String(known ?? '')
    .trim()
    .toUpperCase();
  list.push(plainName(own, 30) ? { name: upper, interface: own } : { name: upper });
}

/**
 * The main program of a code-facts object (`PROG <name>`, `FUGR <group>`):
 * the program a CALL CUSTOMER-FUNCTION in it names its exit by; undefined
 * for any other object.
 */
function mainProgram(object) {
  const text = String(object ?? '');
  if (text.startsWith('PROG ')) return text.slice(5).trim();
  if (text.startsWith('FUGR ')) return `SAPL${text.slice(5).trim()}`;
  return undefined;
}

/** The number of a customer function as written, its quotes dropped. */
function functionNumber(number) {
  return String(number ?? '')
    .split("'")
    .join('')
    .trim();
}

/** The names a code-facts enhancement_calls table holds, added to the lists asked for. */
async function fromFacts() {
  const table = JSON.parse((await call('HandlerResource', { action: 'read', uri: factsUri })).text);
  if (table.table !== 'enhancement_calls') throw new Error(`facts must be the enhancement_calls table of a code-facts run; ${factsUri} holds ${table.table ?? 'no table'}`);
  for (const row of table.rows ?? []) {
    if (row.kind === 'get badi' || row.kind === 'call badi') addBadi(badis, row.badi, 30);
    else if (row.kind === 'classic badi' || row.kind === 'classic badi call') addBadi(classic, row.badi, 20, row.interface);
    else if (row.kind === 'customer function' && row.dynamic !== true) {
      const program = mainProgram(row.object);
      const number = functionNumber(row.number);
      const name = program === undefined || number === '' ? '' : `EXIT_${program}_${number}`;
      if (plainName(name, 30) && !functions.includes(name)) functions.push(name);
    }
  }
}

// ---- the tables: what route sql and route helper-class add -------------------------

/**
 * The reads of the tables for what ADT did not give (`need`: the names of
 * each kind), each { id, table, fields, where }: independent of each other
 * (what one needs of another is a subquery), so the SQL read runs them side
 * by side and a helper class runs them all at once. A new BAdI ADT read is
 * read in BADI_MAIN alone; one ADT could not read also in BADI_SPOT and
 * BADI_IMPL.
 */
function tableReads(need) {
  const reads = [];
  const read = (id, table, fields, where) => reads.push({ id, table, fields, where });
  if (need.badis.length > 0) {
    read('main', 'BADI_MAIN', 'BADI_NAME, INTERFACE_NAME, SINGLE_USE, DEFAULT_CLASS', `badi_name IN ( ${listOf(need.badis)} )`);
  }
  if (need.unreadBadis.length > 0) {
    const named = `badi_name IN ( ${listOf(need.unreadBadis)} )`;
    read('spot', 'BADI_SPOT', 'BADI_NAME, ENHSPOTNAME', named);
    read('impl', 'BADI_IMPL', 'BADI_NAME, POS, ENHNAME, BADI_IMPL, CLASS_NAME, IS_DEFAULT', named);
  }
  if (need.classic.length > 0) {
    const named = `exit_name IN ( ${listOf(need.classic)} )`;
    const implemented = `imp_name IN ( SELECT imp_name FROM sxc_exit WHERE ${named} )`;
    read('sxs_attr', 'SXS_ATTR', 'EXIT_NAME, MLTP_USE, FLT_TYPE, INTERNAL, MIG_BADI_NAME', named);
    read('sxs_inter', 'SXS_INTER', 'EXIT_NAME, INTER_NAME', named);
    read('sxc_exit', 'SXC_EXIT', 'IMP_NAME, EXIT_NAME', named);
    read('sxc_attr', 'SXC_ATTR', 'IMP_NAME, ACTIVE', implemented);
    read('sxc_class', 'SXC_CLASS', 'IMP_NAME, INTER_NAME, IMP_CLASS', implemented);
  }
  if (need.functions.length > 0) {
    const enhancements = `SELECT name FROM modsap WHERE typ = 'E' AND member IN ( ${listOf(need.functions)} )`;
    read('modsap', 'MODSAP', 'NAME, MEMBER', `typ = 'E' AND member IN ( ${listOf(need.functions)} )`);
    read('modact', 'MODACT', 'NAME, MEMBER', `member IN ( ${enhancements} )`);
    read('modattr', 'MODATTR', 'NAME, STATUS', `name IN ( SELECT name FROM modact WHERE member IN ( ${enhancements} ) )`);
    // Who calls each exit, as read-callers.js reads it: the calling includes
    // from the cross-reference index, and the programs of each.
    const called = `type = 'F' AND name IN ( ${listOf(need.functions)} )`;
    read('cross', 'CROSS', 'NAME, INCLUDE', called);
    read('d010inc', 'D010INC', 'MASTER, INCLUDE', `include IN ( SELECT include FROM cross WHERE ${called} )`);
  }
  return reads;
}

/** A read's SQL. */
const sqlOf = (read) => `SELECT ${read.fields.toLowerCase()} FROM ${read.table.toLowerCase()} WHERE ${read.where}`;

/**
 * The tables by the SQL read: a map id → rows; undefined where the server
 * serves no SQL read (its first read refused).
 */
async function bySql(reads) {
  const [first, ...rest] = reads;
  const opened = await sqlRows(sqlOf(first), 50, 0, `${first.table}`);
  if (opened.refused !== undefined) return undefined;
  const answered = [opened, ...(await inLanes(rest, (read, key) => sqlRows(sqlOf(read), 50, key, `${read.table}`)))];
  const rows = new Map();
  answered.forEach((read, at) => {
    if (read.refused !== undefined) throw new Error(read.refused);
    if (read.incomplete !== undefined) short.push(read.incomplete);
    rows.set(reads[at].id, read.rows);
  });
  return rows;
}

/** What marks the helper class's lines in its console output. */
const MARK = 'RSE:';

/** A text as ABAP literals joined by &&, each short enough for one line of source. */
function abapText(text) {
  const parts = [];
  for (let at = 0; at < text.length; at += 120) parts.push(`\`${text.slice(at, at + 120)}\``);
  return parts.length === 0 ? '``' : parts.join('\n        && ');
}

/** The source of the helper class: each read selected, each row written field by field. */
function helperSource(className, reads) {
  const lower = className.toLowerCase();
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    '  PRIVATE SECTION.',
    '    METHODS read IMPORTING id TYPE string table TYPE string fields TYPE string where TYPE string out TYPE REF TO if_oo_adt_classrun_out.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD read.',
    '    DATA rows TYPE REF TO data.',
    '    FIELD-SYMBOLS <rows> TYPE STANDARD TABLE.',
    '    CREATE DATA rows TYPE STANDARD TABLE OF (table).',
    '    ASSIGN rows->* TO <rows>.',
    '    SELECT (fields) FROM (table) WHERE (where) INTO CORRESPONDING FIELDS OF TABLE @<rows>.',
    '    SPLIT fields AT `,` INTO TABLE DATA(names).',
    '    LOOP AT <rows> ASSIGNING FIELD-SYMBOL(<row>).',
    `      out->write( |${MARK}R{ id }| ).`,
    '      LOOP AT names INTO DATA(name).',
    '        DATA(component) = condense( name ).',
    '        ASSIGN COMPONENT component OF STRUCTURE <row> TO FIELD-SYMBOL(<value>).',
    '        IF sy-subrc = 0 AND <value> IS NOT INITIAL.',
    `          out->write( |${MARK}V{ component }={ <value> }| ).`,
    '        ENDIF.',
    '      ENDLOOP.',
    '    ENDLOOP.',
    '  ENDMETHOD.',
    '',
    '  METHOD if_oo_adt_classrun~main.',
    ...reads.map((read) => `    read( id = \`${read.id}\` table = \`${read.table}\` fields = \`${read.fields}\`\n      where = ${abapText(read.where)} out = out ).`),
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** The helper class's output read back: a map id → rows, each row its fields by name. */
function readOutput(output) {
  const rows = new Map();
  let row;
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('END')) {
      ended = true;
    } else if (rest.startsWith('R')) {
      const id = rest.slice(1).trim();
      row = {};
      if (!rows.has(id)) rows.set(id, []);
      rows.get(id).push(row);
    } else if (rest.startsWith('V') && row !== undefined) {
      const equals = rest.indexOf('=');
      if (equals > 1) row[rest.slice(1, equals)] = rest.slice(equals + 1).trimEnd();
    }
  }
  if (!ended) throw new Error('the helper class stopped before it wrote all rows (no END mark in its output)');
  return rows;
}

/** A flag of SAP (`X`) as true or false. */
const flag = (row, name) => cell(row, name) === 'X';

/** The rows a read answered, none where it answered none. */
const rowsOf = (tables, id) => tables.get(id) ?? [];

/** The names the tables answered with a row: their gaps of what the tables give are dropped. */
const tablesAnswered = new Set();

/**
 * The new BAdIs ADT read, with what the tables add: whether each is for
 * single use and its default class (BADI_MAIN). A BAdI ADT could not read
 * is the tables' alone: its spot (BADI_SPOT), its interface and its
 * implementations BADI_IMPL holds, all active; its inactive ones, which
 * only ADT lists, a gap saying why ADT did not read them. One ADT found no
 * definition of is not read again.
 */
function badisWithTables(tables, byAdt) {
  const main = rowsOf(tables, 'main');
  const spots = rowsOf(tables, 'spot');
  const implementations = rowsOf(tables, 'impl');
  const found = [];
  for (const { name } of badis) {
    const adt = byAdt.get(name);
    if (adt === undefined) continue;
    const row = main.find((each) => cell(each, 'BADI_NAME') === name);
    if (row === undefined) {
      // BADI_MAIN has no row: what ADT read stands, its gaps with it.
      if (!adtUnread.has(name)) found.push(adt);
      continue;
    }
    tablesAnswered.add(name);
    const extra = { single_use: flag(row, 'SINGLE_USE') };
    if (cell(row, 'DEFAULT_CLASS') !== '') extra.default_class = cell(row, 'DEFAULT_CLASS');
    if (!adtUnread.has(name)) {
      found.push({ ...adt, ...extra });
      continue;
    }
    const spot = cell(spots.find((each) => cell(each, 'BADI_NAME') === name) ?? {}, 'ENHSPOTNAME');
    const own = implementations.filter((each) => cell(each, 'BADI_NAME') === name).sort((first, second) => Number(cell(first, 'POS')) - Number(cell(second, 'POS')));
    const why = gaps
      .filter((gap) => gap.target === name && gap.code !== 'tables_only')
      .map((gap) => gap.message)
      .join('; ');
    gaps.push({ target: name, code: 'inactive_unknown', message: `its inactive implementations are not known: BADI_IMPL holds only the active ones, and ADT, which lists them all, did not read it: ${why}` });
    found.push({
      badi: name,
      spot,
      interface: cell(row, 'INTERFACE_NAME'),
      ...extra,
      implementations: own.map((each) => {
        const implementation = { implementation: cell(each, 'BADI_IMPL'), enhancement: cell(each, 'ENHNAME'), class: cell(each, 'CLASS_NAME') };
        if (flag(each, 'IS_DEFAULT')) implementation.default = true;
        implementation.active = true;
        return implementation;
      }),
    });
  }
  return found;
}

/** A BAdI implementation as ADT's metadata of its enhancement implementation `enhancement` says it. */
function implementationOf(enhancement, each) {
  const implementation = { implementation: String(each.name ?? '').toUpperCase(), enhancement };
  if (each.implementing_class !== undefined) implementation.class = String(each.implementing_class).toUpperCase();
  if (each.default === true) implementation.default = true;
  if (each.active !== undefined) implementation.active = each.active;
  return implementation;
}

/**
 * The classic BAdIs from the tables, each with the classes ADT's where-used
 * list of its interface names where the tables give that interface.
 */
function classicWithTables(tables, byAdt) {
  const attributes = rowsOf(tables, 'sxs_attr');
  const interfaces = rowsOf(tables, 'sxs_inter');
  const exits = rowsOf(tables, 'sxc_exit');
  const states = rowsOf(tables, 'sxc_attr');
  const classes = rowsOf(tables, 'sxc_class');
  const found = [];
  for (const { name } of classic) {
    const row = attributes.find((each) => cell(each, 'EXIT_NAME') === name);
    if (row === undefined) continue;
    const inter = interfaces.find((each) => cell(each, 'EXIT_NAME') === name);
    const badi = { badi: name };
    if (inter !== undefined) badi.interface = cell(inter, 'INTER_NAME');
    badi.multiple_use = flag(row, 'MLTP_USE');
    if (cell(row, 'FLT_TYPE') !== '') badi.filter_type = cell(row, 'FLT_TYPE');
    if (flag(row, 'INTERNAL')) badi.internal = true;
    if (cell(row, 'MIG_BADI_NAME') !== '') badi.migrated_to = cell(row, 'MIG_BADI_NAME');
    badi.implementations = exits
      .filter((each) => cell(each, 'EXIT_NAME') === name)
      .map((each) => cell(each, 'IMP_NAME'))
      .sort()
      .map((implementation) => {
        const own = { implementation };
        const at = classes.find((one) => cell(one, 'IMP_NAME') === implementation && (badi.interface === undefined || cell(one, 'INTER_NAME') === badi.interface));
        if (at !== undefined) own.class = cell(at, 'IMP_CLASS');
        const state = states.find((one) => cell(one, 'IMP_NAME') === implementation);
        own.active = state !== undefined && flag(state, 'ACTIVE');
        return own;
      });
    const adt = byAdt.get(name);
    if (adt?.classes !== undefined && adt.interface === badi.interface) {
      badi.classes = adt.classes;
      if (adt.example_classes !== undefined) badi.example_classes = adt.example_classes;
    }
    tablesAnswered.add(name);
    found.push(badi);
  }
  return found;
}

/** The customer exits from the tables, each with its group and includes where ADT read them. */
function functionsWithTables(tables, byAdt) {
  const members = rowsOf(tables, 'modsap');
  const projects = rowsOf(tables, 'modact');
  const statuses = rowsOf(tables, 'modattr');
  const calls = rowsOf(tables, 'cross');
  const masters = rowsOf(tables, 'd010inc');
  /** The includes that call `name`, each with the programs that include it, the include itself where none does. */
  const callersOf = (name) =>
    [...new Set(calls.filter((row) => cell(row, 'NAME') === name).map((row) => cell(row, 'INCLUDE')))]
      .filter((include) => include !== '')
      .sort()
      .map((include) => {
        const listed = [...new Set(masters.filter((row) => cell(row, 'INCLUDE') === include).map((row) => cell(row, 'MASTER')))].filter((master) => master !== '').sort();
        return { include, programs: listed.length === 0 ? [include] : listed };
      });
  const found = [];
  for (const name of functions) {
    const member = members.find((each) => cell(each, 'MEMBER') === name);
    if (member === undefined) continue;
    const enhancement = cell(member, 'NAME');
    const adt = byAdt.get(name);
    tablesAnswered.add(name);
    found.push({
      ...(adt?.function_group === undefined ? {} : { function_group: adt.function_group }),
      ...(adt?.includes === undefined ? {} : { includes: adt.includes }),
      function: name,
      enhancement,
      projects: projects
        .filter((each) => cell(each, 'MEMBER') === enhancement)
        .map((each) => cell(each, 'NAME'))
        .sort()
        .map((project) => {
          const status = cell(statuses.find((one) => cell(one, 'NAME') === project) ?? {}, 'STATUS');
          return { project, status, active: status === 'A' };
        }),
      callers: callersOf(name),
    });
  }
  return found;
}

// ---- ADT first: route adt --------------------------------------------------------

/** The new BAdIs ADT could not read (no definition read, no interface, no where-used list): the tables read them whole. */
const adtUnread = new Set();

/** A new BAdI ADT could not read, marked so, with no implementation. */
function unread(badi) {
  adtUnread.add(badi.badi);
  return { ...badi, implementations: [] };
}

/** What only the tables hold, as a gap of route adt names it. */
const TABLES_WAY = 'the SQL read (HandlerGetData: start the server with --enable-data-tools) or a temporary helper class (start the server with --allow-workaround)';

/** The where-used list of an object: its result items, a shortfall kept; a list not read is an error. */
async function usersOf(type, name, key) {
  const answer = await call(...TOOL.whereUsed(type, name), key);
  const query = answer.queries?.[0];
  const errors = query?.errors ?? [];
  if (query === undefined || errors.length > 0) {
    const words = errors.map((error) => error.message).join('; ');
    throw new Error(`the where-used list of ${name} was not read: ${words === '' ? 'no list in the answer' : words}`);
  }
  const counted = query.totals?.references_sap ?? 0;
  const returned = query.totals?.references_returned ?? 0;
  if (counted > returned) short.push(`the where-used list of ${name}: SAP counts ${counted} usages, its list holds ${returned}`);
  return (query.items ?? []).filter((item) => item.role === 'result');
}

/** The spot an ADT URI of a BAdI definition names: `…/enhsxsb/<spot>#type=enhs%2fxb;name=<badi>`. */
function spotOfUri(uri) {
  const text = String(uri ?? '');
  const at = text.indexOf('/enhsxsb/');
  if (at === -1) return undefined;
  const rest = text.slice(at + '/enhsxsb/'.length);
  const end = rest.indexOf('#');
  const spot = (end === -1 ? rest : rest.slice(0, end)).toUpperCase();
  return plainName(spot, 30) ? spot : undefined;
}

/**
 * A new BAdI by ADT: its definition found by its exact name, unless the
 * spot or the interface was given; its interface from the spot; the
 * enhancement implementations the interface's where-used list names, each
 * read for its implementations of this BAdI. Undefined where SAP has no
 * definition of the name.
 */
async function badiByAdt(given, key) {
  const badi = { badi: given.name };
  let spot = given.spot;
  let face = given.interface;
  if (face === undefined && spot === undefined) {
    const found = await settled(() => call(...TOOL.definition(given.name), key));
    if (found.failed !== undefined) {
      gaps.push({ target: given.name, code: 'definition_unread', message: `its spot and interface are not known: the search for its definition failed: ${found.failed}` });
      return unread(badi);
    }
    const exact = (found.read.items ?? []).find((item) => item.object_type === 'ENHS/XB' && String(item.object_name ?? '').toUpperCase() === given.name);
    if (exact === undefined) return undefined;
    spot = spotOfUri(exact.uri);
  }
  if (spot !== undefined) badi.spot = spot;
  if (face === undefined && spot !== undefined) {
    const read = await settled(() => call(...TOOL.spot(spot), key));
    const definition = (read.read?.metadata?.badi_definitions ?? []).find((each) => String(each.name ?? '').toUpperCase() === given.name);
    if (definition?.interface !== undefined) face = String(definition.interface).toUpperCase();
    else gaps.push({ target: given.name, code: 'interface_unknown', message: `its interface is not known: the spot ${spot} ${read.failed === undefined ? 'names no such BAdI definition with an interface' : `was not read: ${read.failed}`}; give it as { name, interface }` });
  } else if (face === undefined) {
    gaps.push({ target: given.name, code: 'interface_unknown', message: 'its interface is not known: its definition names no spot; give it as { name, interface }' });
  }
  if (face === undefined) return unread(badi);
  badi.interface = face;
  gaps.push({ target: given.name, code: 'tables_only', message: `whether it is for single use and its default class are in BADI_MAIN, which this route does not read: ${TABLES_WAY}` });
  const users = await settled(() => usersOf('INTF/OI', face, key));
  if (users.failed !== undefined) {
    gaps.push({ target: given.name, code: 'implementations_unread', message: users.failed });
    return unread(badi);
  }
  const enhancements = [...new Set(users.read.filter((item) => item.object_type === 'ENHO/XHB').map((item) => String(item.object_name ?? '').toUpperCase()))].sort();
  badi.implementations = [];
  for (const enhancement of enhancements) {
    const read = await settled(() => call(...TOOL.metadata(enhancement), key));
    if (read.failed !== undefined) {
      gaps.push({ target: enhancement, code: 'implementation_unread', message: `its BAdI implementations are not known: ${read.failed}` });
      continue;
    }
    for (const each of read.read.metadata?.badi_implementations ?? []) {
      if (String(each.badi_definition ?? '').toUpperCase() === given.name) badi.implementations.push(implementationOf(enhancement, each));
    }
  }
  return badi;
}

/** Whether a class a where-used list names is SAP's proxy of a classic BAdI (CL_EX_), which calls its implementations. */
const isProxy = (name) => name.startsWith('CL_EX_');

/** Whether a class is SAP's example implementation of a classic BAdI (CL_EXM_IM_), which an implementation may use as its class. */
const isExample = (name) => name.startsWith('CL_EXM_IM_');

/** A classic BAdI by ADT: the classes its interface's where-used list names, the interface by SAP's convention where none is given. */
async function classicByAdt(given, key) {
  const badi = { badi: given.name, interface: given.interface ?? `IF_EX_${given.name}` };
  if (given.interface === undefined) badi.interface_by = 'convention';
  gaps.push({ target: given.name, code: 'tables_only', message: `its implementations by name, whether each is active and which of them uses SAP's example class are in SXC_EXIT, SXC_ATTR and SXC_CLASS, which this route does not read: ${TABLES_WAY}` });
  const users = await settled(() => usersOf('INTF/OI', badi.interface, key));
  if (users.failed !== undefined) {
    gaps.push({ target: given.name, code: 'classes_unread', message: users.failed });
    return { ...badi, classes: [] };
  }
  const classes = users.read.filter((item) => item.object_type === 'CLAS/OC').map((item) => String(item.object_name ?? '').toUpperCase());
  const kept = [...new Set(classes)].filter((name) => !isProxy(name)).sort();
  const examples = kept.filter(isExample);
  return { ...badi, classes: kept, ...(examples.length === 0 ? {} : { example_classes: examples }) };
}

/** The includes a function's code names: each `INCLUDE <name>.` statement. */
function includesNamed(source) {
  const names = [];
  for (const line of String(source ?? '').split('\n')) {
    const words = line
      .trim()
      .split(' ')
      .filter((word) => word !== '');
    if (words[0]?.toUpperCase() !== 'INCLUDE' || words[1] === undefined) continue;
    const name = words[1].split('.').join('').toUpperCase();
    if (plainName(name, 40) && !names.includes(name)) names.push(name);
  }
  return names;
}

/** A customer exit by ADT: its function's group and the code of each include the function names. Undefined where the function is not read. */
async function functionByAdt(name, key) {
  const read = await settled(() => call(...TOOL.functionModule(name), key));
  if (read.failed !== undefined) {
    gaps.push({ target: name, code: 'function_unread', message: read.failed });
    return undefined;
  }
  gaps.push({ target: name, code: 'tables_only', message: `its SAP enhancement and the projects that hold it, with their status, are in MODSAP, MODACT and MODATTR, and who calls it by CALL FUNCTION in the cross-reference index (CROSS, D010INC), which this route does not read (its CALL CUSTOMER-FUNCTION calls are read from its program's source): ${TABLES_WAY}` });
  const exit = { function: name };
  if (read.read.function_group_name !== undefined) exit.function_group = String(read.read.function_group_name).toUpperCase();
  exit.includes = [];
  for (const include of includesNamed(read.read.source)) {
    const code = await settled(() => call(...TOOL.include(include), key));
    // SAP answers ExceptionResourceNotFound for an include the function names
    // that was never created: the exit's code was never written.
    if (code.failed !== undefined && code.failed.includes('ExceptionResourceNotFound')) {
      exit.includes.push({ include, created: false });
      continue;
    }
    if (code.failed !== undefined) {
      gaps.push({ target: include, code: 'include_unread', message: code.failed });
      continue;
    }
    exit.includes.push({ include, lines: String(code.read.source ?? '').split('\n') });
  }
  return exit;
}

// ---- the source: CALL CUSTOMER-FUNCTION, which the index may not record -------

/**
 * A customer exit's program and number: EXIT_<program>_<number>, the number
 * three digits, as CALL CUSTOMER-FUNCTION '<number>' in <program> calls it;
 * `undefined` for any other name.
 */
function customerExitOf(name) {
  const end = name.lastIndexOf('_');
  const number = name.slice(end + 1);
  const program = name.slice('EXIT_'.length, end);
  const digits = number.length === 3 && [...number].every((character) => character >= '0' && character <= '9');
  if (!name.startsWith('EXIT_') || !digits || program === '') return undefined;
  return { program, number };
}

/** What the source search reads for `program`: a function group's SAPL program as its group, else the program. */
function searchTargetOf(program) {
  const slash = program.startsWith('/') ? program.indexOf('/', 1) + 1 : 0;
  const prefix = program.slice(0, slash);
  const own = program.slice(slash);
  if (own.startsWith('SAPL') && own.length > 4) return { object_type: 'FUGR/F', object_name: `${prefix}${own.slice(4)}` };
  return { object_type: 'PROG/P', object_name: program };
}

const CUSTOMER_FUNCTION = 'CUSTOMER-FUNCTION';

/**
 * The number a CALL CUSTOMER-FUNCTION statement names: the literal after
 * CUSTOMER-FUNCTION, as written; `undefined` when the statement shows none
 * (a comment holding the words included, the text before a `"` on the line).
 */
function calledNumberOf(snippet) {
  const text = String(snippet ?? '');
  const at = text.toUpperCase().indexOf(CUSTOMER_FUNCTION);
  if (at < 0 || text.slice(0, at).includes('"')) return undefined;
  const open = text.indexOf("'", at + CUSTOMER_FUNCTION.length);
  const close = open < 0 ? -1 : text.indexOf("'", open + 1);
  if (close < 0 || text.slice(at + CUSTOMER_FUNCTION.length, open).trim() !== '') return undefined;
  return text.slice(open + 1, close).trim();
}

/**
 * Each customer exit's calls in its program's source, as read-callers.js
 * reads them, where the index read here holds no call of it (`known`: the
 * exits it answered callers for): one search of the program with every
 * include its source names, for CALL CUSTOMER-FUNCTION, per program — on
 * every route. A map exit → the includes that call it; a search refused, or
 * one that left a source unread, is a line of `incomplete`.
 */
async function sourceCallers(names, known) {
  const exits = new Map();
  for (const name of names) {
    const exit = customerExitOf(name);
    if (exit === undefined || known.has(name)) continue;
    if (!exits.has(exit.program)) exits.set(exit.program, new Map());
    exits.get(exit.program).set(exit.number, name);
  }
  const callers = new Map();
  for (const [program, numbers] of exits) {
    const what = `the source of ${program} with its includes (HandlerSearch search_source, ${CUSTOMER_FUNCTION})`;
    const found = await settled(() => call(...TOOL.sourceSearch(CUSTOMER_FUNCTION, searchTargetOf(program)), 0));
    if (found.failed !== undefined) {
      short.push(`${what}: the search was refused: ${found.failed}`);
      continue;
    }
    const unread = found.read.unread ?? [];
    if (unread.length > 0 || found.read.truncated?.by_unread === true) {
      short.push(`${what}: ${unread.length} sources could not be read and were not searched${unread.length === 0 ? '' : `: ${unread.map((source) => source.object_name).join(', ')}`}`);
    }
    for (const hit of found.read.results ?? []) {
      const name = numbers.get(calledNumberOf(hit.snippet));
      const include = String(hit.include ?? hit.object_name ?? '');
      if (name === undefined || include === '') continue;
      if (!callers.has(name)) callers.set(name, { program, includes: new Set() });
      callers.get(name).includes.add(include);
    }
  }
  return callers;
}

/** `exit`'s callers with those its program's source names, each include once, the program including it. */
function withSourceCallers(exit, source) {
  const found = source.get(exit.function);
  if (found === undefined) return exit;
  const callers = [...(exit.callers ?? [])];
  for (const include of found.includes) {
    if (!callers.some((caller) => caller.include === include)) callers.push({ include, programs: [found.program] });
  }
  callers.sort((first, second) => first.include.localeCompare(second.include));
  return { ...exit, callers };
}

// ---- the run ----------------------------------------------------------------------

if (factsUri !== undefined) await fromFacts();
// Each case by ADT first (the library README, rule 2): what it gives is read
// by it, and only what the tables alone hold goes on to them.
const cases = [...badis.map((each) => ['badi', each]), ...classic.map((each) => ['classic', each]), ...functions.map((each) => ['function', each])];
const lanes = await inLanes(cases, ([kind, each], key) => (kind === 'badi' ? badiByAdt(each, key) : kind === 'classic' ? classicByAdt(each, key) : functionByAdt(each, key)));
const byAdt = { badi: new Map(), classic: new Map(), function: new Map() };
cases.forEach(([kind, each], at) => {
  if (lanes[at] !== undefined) byAdt[kind].set(kind === 'function' ? each : each.name, lanes[at]);
});
const reads = tableReads({
  badis: badis.map((each) => each.name).filter((name) => byAdt.badi.has(name)),
  unreadBadis: badis.map((each) => each.name).filter((name) => adtUnread.has(name)),
  classic: classic.map((each) => each.name),
  functions,
});
let route = 'adt';
let helper = {};
// Nothing left for the tables: they are not read.
let tables = reads.length === 0 ? undefined : await bySql(reads);
if (tables !== undefined) route = 'sql';
else if (reads.length > 0 && temporary.allowed) {
  route = 'helper-class';
  const className = helperName('RSE');
  const made = await inHelperClass(className, helperSource(className, reads), 'Temporary: reads the tables of enhancements', readOutput);
  tables = made.result;
  helper = made.helper;
}
const adtFound = (kind, names) => names.map((name) => byAdt[kind].get(name)).filter((each) => each !== undefined);
const found =
  tables === undefined
    ? { badis: adtFound('badi', badis.map((each) => each.name)), classic: adtFound('classic', classic.map((each) => each.name)), functions: adtFound('function', functions) }
    : { badis: badisWithTables(tables, byAdt.badi), classic: classicWithTables(tables, byAdt.classic), functions: functionsWithTables(tables, byAdt.function) };
const fromSource = await sourceCallers(functions, new Set(found.functions.filter((exit) => (exit.callers ?? []).length > 0).map((exit) => exit.function)));
found.functions = found.functions.map((exit) => withSourceCallers(exit, fromSource));
// Where a read is short, a name without a row may still have one; route adt
// tells absence only of a new BAdI its search did not find.
const known = (list, key) => new Set(list.map((each) => each[key]));
const absent =
  short.length > 0
    ? []
    : route === 'adt'
      ? badis.map((each) => each.name).filter((name) => !known(found.badis, 'badi').has(name))
      : [
          ...badis.map((each) => each.name).filter((name) => !known(found.badis, 'badi').has(name)),
          ...classic.map((each) => each.name).filter((name) => !known(found.classic, 'badi').has(name)),
          ...functions.filter((name) => !known(found.functions, 'function').has(name)),
        ];
/** What ADT could not give and the tables gave: its gap goes where the tables answered. */
const TABLES_GAVE = ['tables_only', 'definition_unread', 'interface_unknown', 'implementations_unread', 'classes_unread'];
const reported = gaps.filter((gap) => !absent.includes(gap.target) && !(tablesAnswered.has(gap.target) && TABLES_GAVE.includes(gap.code)));
return stored({
  route,
  ...found,
  ...(absent.length === 0 ? {} : { absent }),
  ...(reported.length === 0 ? {} : { gaps: reported }),
  ...(short.length === 0 ? {} : { incomplete: short }),
  ...helper,
});

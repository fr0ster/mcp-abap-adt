/**
 * @script read-modifications
 * @description Reads SAP's log of modifications (SMODILOG), which ADT does not serve: which
 * objects are changed, in which part, by whom and by which request; stores each object in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads the log of modifications SAP keeps (SMODILOG), which ADT does not serve, with the SQL read where the server serves it (--enable-data-tools; else it says so): for objects, the objects of packages, or transport requests, each changed object with its changes — the part changed (a form, a method, a screen, a module of its flow logic …), the operation, the main program and include, the user, the date and time and the request. It also finds changes made without the Modification Assistant, which leave no mark in the source, and changes outside the code, screens included. Corrections of SAP notes (operation NOTE) are counted apart. Creates nothing. Measured on premise on a user exit include changed outside the Modification Assistant: operation ALL with prot_only X, and the source carries the change with no mark.",
 *   "properties": {
 *     "objects": {"type": "array", "items": {"type": "string"}, "description": "With objects: the changed objects, each a name in the object directory (a program, a function group, a class, a table …); a program also finds the changes logged for its includes."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "With packages: the packages whose objects are read."},
 *     "requests": {"type": "array", "items": {"type": "string"}, "description": "With requests: the transport requests or tasks whose logged changes are read (a task is read as its request)."}
 *   },
 *   "anyOf": [{"required": ["objects"]}, {"required": ["packages"]}, {"required": ["requests"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { objects: [{ object_type, object, changes: [{ part_type, part, element_type?, element?, operation, main_program?, include?, user, date, time, request?, attributes? }], note_corrections }], absent?, note_corrections, without_request, incomplete? }: each changed object with the changes logged for it, by date and time, and the number of SAP note corrections logged for it, counted apart (operation NOTE); part_type and part name the part changed (REPS an include, METH a method, DYNP a screen …), element_type and element what in it (PU a form, MODL a module of a screen's flow logic …); operation as SAP logs it (MOD a change made with the Modification Assistant, ALL the whole part, NEW, IMP …); request is absent where the log holds none, and without_request counts those changes; attributes holds the log's other columns that carry a value (prot_only X: only logged, without upgrade support; inactive; spau …), as SAP names them in lower case; absent names each object, package or request asked for with no row in the log; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. It is stored unit by unit, each object a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with HandlerResource read; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result are answered beside.",
 *   "properties": {
 *     "routes": {"type": "array", "items": {"enum": ["sql"]}},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "absent": {"type": "array"},
 *     "note_corrections": {"type": "integer"},
 *     "without_request": {"type": "integer"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["routes", "stored_in", "resources", "next", "counts", "stored", "note_corrections", "without_request"]
 * }
 * @purpose Reads SAP's modification log (SMODILOG): which objects are changed, in which part, by whom and in which transport.
 * @calls HandlerGetData
 * @calls HandlerResource write
 * @route sql: tool HandlerGetData
 * @kind onprem
 * @needs datapreview/freestyle
 * @tables E070, SMODILOG, TADIR
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-modifications';

/** The units the result is stored in: one changed object, each. */
const UNITS = {
  objects: {
    list: true,
    unit: (object) => `${object.object_type} ${object.object}`,
    holds: (object) => `the modifications of ${object.object_type} ${object.object}: ${object.changes.length} changes, ${object.note_corrections} SAP note corrections`,
  },
};


/**
 * The answer (the library README, "What a script answers"): the result
 * stored unit by unit, each unit of `UNITS` (a member of a list field, or a
 * whole field) a session resource of its own, so a broad read is never
 * refused whole by the store's bound of one resource; and an index of the
 * units, each with its resource's URI and a line saying what it holds. The
 * model is answered the index, the counts and the run's facts (its routes,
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

/** The names of one list argument, checked, upper case, each once. */
function namesOf(field, most, what) {
  const names = [];
  for (const [at, each] of (args[field] ?? []).entries()) {
    const name = String(each ?? '').trim().toUpperCase();
    if (!plainName(name, most)) throw new Error(`${field}[${at}] must be ${what}: letters, digits, _, / and $, at most ${most}`);
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

const given = ['objects', 'packages', 'requests'].filter((field) => args[field] !== undefined);
if (given.length !== 1) throw new Error('give one of objects, packages or requests');
const mode = given[0];
const LENGTHS = { objects: 40, packages: 30, requests: 20 };
const WHAT = { objects: 'an object name', packages: 'a package name', requests: 'a transport request or task' };
const names = namesOf(mode, LENGTHS[mode], WHAT[mode]);
if (names.length === 0) throw new Error(`${mode} must name one, at least`);

/** The error of a read with no way here: what it needs, and each way it could take. */
function lacking(need, ways) {
  return new Error(`${need}: this read needs ${ways.join(', or ')}; none is there, so nothing was read and nothing was created`);
}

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


// ---- the log -------------------------------------------------------------------

/** `text` as a literal of SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** A list of values as SQL writes it. */
const listOf = (values) => values.map(literal).join(', ');

/** The log's columns a change is made of; any other column with a value goes into its attributes. */
const COLUMNS = ['OBJ_TYPE', 'OBJ_NAME', 'SUB_TYPE', 'SUB_NAME', 'INT_TYPE', 'INT_NAME', 'OPERATION', 'MAIN_PROG', 'INCLUDE', 'MOD_USER', 'MOD_DATE', 'MOD_TIME', 'TRKORR'];
const ATTRIBUTES = ['MOD_NAME', 'MOD_LANGU', 'ACTIVE', 'INACTIVE', 'UPGRADE', 'PRE_CORR', 'PROT_ONLY', 'UPG_MODE', 'MARK', 'SPAU', 'SPAU_CODE'];

/** The SELECT of the log, its columns prefixed with `prefix` (`s~` where it is joined). */
function selectOf(prefix) {
  return `SELECT ${[...COLUMNS, ...ATTRIBUTES].map((column) => `${prefix}${column.toLowerCase()}`).join(', ')}`;
}

/** Blanks inside a name as SAP pads them (a screen's program and number), one each. */
function spaced(text) {
  return text
    .split(' ')
    .filter((part) => part !== '')
    .join(' ');
}

/** `YYYYMMDD` as `YYYY-MM-DD`. */
const dayOf = (date) => (date.length === 8 ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}` : date);
/** `HHMMSS` as `HH:MM:SS`. */
const timeOf = (time) => (time.length === 6 ? `${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4)}` : time);

/** A change as answered, from its log row. */
function changeOf(row) {
  const change = { part_type: cell(row, 'SUB_TYPE'), part: spaced(cell(row, 'SUB_NAME')) };
  if (cell(row, 'INT_TYPE') !== '') change.element_type = cell(row, 'INT_TYPE');
  if (cell(row, 'INT_NAME') !== '') change.element = spaced(cell(row, 'INT_NAME'));
  change.operation = cell(row, 'OPERATION');
  if (cell(row, 'MAIN_PROG') !== '') change.main_program = cell(row, 'MAIN_PROG');
  if (cell(row, 'INCLUDE') !== '') change.include = cell(row, 'INCLUDE');
  change.user = cell(row, 'MOD_USER');
  change.date = dayOf(cell(row, 'MOD_DATE'));
  change.time = timeOf(cell(row, 'MOD_TIME'));
  if (cell(row, 'TRKORR') !== '') change.request = cell(row, 'TRKORR');
  const attributes = {};
  for (const column of ATTRIBUTES) {
    if (cell(row, column) !== '') attributes[column.toLowerCase()] = cell(row, column);
  }
  if (Object.keys(attributes).length > 0) change.attributes = attributes;
  return change;
}

/**
 * The changed objects of the log rows, by object type and name: each with
 * its changes by date and time, the SAP note corrections counted apart.
 */
function objectsOf(rows) {
  const objects = new Map();
  for (const row of rows) {
    const key = `${cell(row, 'OBJ_TYPE')} ${cell(row, 'OBJ_NAME')}`;
    if (!objects.has(key)) objects.set(key, { object_type: cell(row, 'OBJ_TYPE'), object: cell(row, 'OBJ_NAME'), changes: [], note_corrections: 0 });
    const object = objects.get(key);
    if (cell(row, 'OPERATION') === 'NOTE') object.note_corrections += 1;
    else object.changes.push(changeOf(row));
  }
  const when = (change) => `${change.date} ${change.time}`;
  for (const object of objects.values()) object.changes.sort((first, second) => when(first).localeCompare(when(second)));
  return [...objects.values()].sort((first, second) => first.object_type.localeCompare(second.object_type) || first.object.localeCompare(second.object));
}

/**
 * The requests the log is read for: for each request asked for, the one
 * the log names — itself, or for a task its request (E070).
 */
async function requestsOf() {
  const read = await sqlRows(`SELECT trkorr, strkorr FROM e070 WHERE trkorr IN ( ${listOf(names)} )`, names.length, 0, 'the requests (E070)');
  if (read.refused !== undefined) return read;
  const asked = new Map();
  for (const name of names) {
    const row = read.rows.find((each) => cell(each, 'TRKORR') === name);
    const parent = row === undefined ? '' : cell(row, 'STRKORR');
    asked.set(name, parent === '' ? name : parent);
  }
  return { asked, incomplete: read.incomplete };
}

const LOG = 'the modification log (SMODILOG)';
const short = [];
let read;
let asked;
if (mode === 'objects') {
  read = await sqlRows(`${selectOf('')} FROM smodilog WHERE obj_name IN ( ${listOf(names)} ) OR main_prog IN ( ${listOf(names)} )`, names.length * 20, 0, LOG);
} else if (mode === 'packages') {
  const join = "FROM smodilog AS s INNER JOIN tadir AS t ON t~pgmid = 'R3TR' AND t~object = s~obj_type AND t~obj_name = s~obj_name";
  read = await sqlRows(`${selectOf('s~')}, t~devclass ${join} WHERE t~devclass IN ( ${listOf(names)} )`, names.length * 50, 0, LOG);
} else {
  const requests = await requestsOf();
  if (requests.refused === undefined) {
    asked = requests.asked;
    if (requests.incomplete !== undefined) short.push(requests.incomplete);
    read = await sqlRows(`${selectOf('')} FROM smodilog WHERE trkorr IN ( ${listOf([...new Set(asked.values())])} )`, names.length * 20, 0, LOG);
  } else {
    read = requests;
  }
}
if (read.refused !== undefined) throw lacking(LOG, [`the SQL read (HandlerGetData: start the server with --enable-data-tools; ${read.refused})`]);
if (read.incomplete !== undefined) short.push(read.incomplete);
const objects = objectsOf(read.rows);
/** Whether the log holds a row for `name`, as it was asked for. */
function found(name) {
  if (mode === 'objects') return read.rows.some((row) => cell(row, 'OBJ_NAME') === name || cell(row, 'MAIN_PROG') === name);
  if (mode === 'packages') return read.rows.some((row) => cell(row, 'DEVCLASS') === name);
  return read.rows.some((row) => cell(row, 'TRKORR') === asked.get(name));
}
// Where a read is short, a name without a row may still have one.
const absent = short.length === 0 ? names.filter((name) => !found(name)) : [];
return stored({
  objects,
  ...(absent.length === 0 ? {} : { absent }),
  note_corrections: objects.reduce((sum, object) => sum + object.note_corrections, 0),
  without_request: objects.reduce((sum, object) => sum + object.changes.filter((change) => change.request === undefined).length, 0),
  ...(short.length === 0 ? {} : { incomplete: short }),
  routes: ['sql'],
});

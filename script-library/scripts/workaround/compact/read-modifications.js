/**
 * @script read-modifications
 * @description Reads SAP's log of modifications (SMODILOG), which ADT does not serve: which
 * objects are changed, in which part, by whom and by which request; returns
 * { summary, data }, the changed objects the data.
 * @input {
 *   "type": "object",
 *   "description": "Reads the log of modifications SAP keeps (SMODILOG), which ADT does not serve, with the SQL read where the server serves it (--enable-data-tools; else it says so): for objects, the objects of packages and transport requests, each alone or together, each changed object with its changes — the part changed (a form, a method, a screen, a module of its flow logic …), the operation, the main program and include, the user, the date and time and the request. It also finds changes made without the Modification Assistant, which leave no mark in the source, and changes outside the code, screens included. Corrections of SAP notes (operation NOTE) are counted apart. Creates nothing. Measured on premise on a user exit include changed outside the Modification Assistant: operation ALL with prot_only X, and the source carries the change with no mark.",
 *   "properties": {
 *     "objects": {"type": "array", "items": {"type": "string"}, "description": "The changed objects, each a name in the object directory (a program, a function group, a class, a table …); a program also finds the changes logged for its includes."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "The packages whose objects are read."},
 *     "requests": {"type": "array", "items": {"type": "string"}, "description": "The transport requests or tasks whose logged changes are read (a task is read as its request)."}
 *   },
 *   "anyOf": [{"required": ["objects"]}, {"required": ["packages"]}, {"required": ["requests"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "JSON { summary: { incomplete?, absent?, note_corrections, without_request, routes, objects }, data: [{ object_type, object, changes: [{ part_type, part, element_type?, element?, operation, main_program?, include?, user, date, time, request?, attributes? }], note_corrections }] }: each changed object with the changes logged for it, by date and time, and the number of SAP note corrections logged for it, counted apart (operation NOTE); part_type and part name the part changed (REPS an include, METH a method, DYNP a screen …), element_type and element what in it (PU a form, MODL a module of a screen's flow logic …); operation as SAP logs it (MOD a change made with the Modification Assistant, ALL the whole part, NEW, IMP …); request is absent where the log holds none, and without_request counts those changes; attributes holds the log's other columns that carry a value (prot_only X: only logged, without upgrade support; inactive; spau …), as SAP names them in lower case; absent names each object, package or request asked for with no row in the log; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. objects in the summary is the number of entries in data.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "routes": {"type": "array", "items": {"enum": ["sql"]}},
 *         "absent": {"type": "array"},
 *         "changes": {"type": "integer"},
 *         "note_corrections": {"type": "integer"},
 *         "without_request": {"type": "integer"},
 *         "incomplete": {"type": "array"},
 *         "objects": {"type": "integer"}
 *       },
 *       "required": ["routes", "changes", "note_corrections", "without_request", "objects"]
 *     },
 *     "data": {"type": "array"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads SAP's modification log (SMODILOG): which objects are changed, in which part, by whom and in which transport.
 * @calls HandlerGetData
 * @route sql: tool HandlerGetData
 * @kind onprem
 * @needs datapreview/freestyle
 * @tables E070, SMODILOG, TADIR
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/**
 * The answer (the library README, "What a script answers"): `data`, each changed object with its changes;
 * and `summary`: what was not read whole first,
 * then the run's facts and the number of objects. The run places it by its size.
 */
function answerOf({ objects: data, incomplete, absent, ...facts }) {
  return {
    summary: {
      ...(incomplete === undefined ? {} : { incomplete }),
      ...(absent === undefined ? {} : { absent }),
      ...facts,
      objects: data.length,
    },
    data,
  };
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

const LENGTHS = { objects: 40, packages: 30, requests: 20 };
const WHAT = { objects: 'an object name', packages: 'a package name', requests: 'a transport request or task' };
/** What is asked for: the names of each argument given; the answer holds what any of them finds. */
const asked = {};
for (const field of ['objects', 'packages', 'requests']) {
  if (args[field] === undefined) continue;
  asked[field] = namesOf(field, LENGTHS[field], WHAT[field]);
  if (asked[field].length === 0) throw new Error(`${field} must name one, at least`);
}
if (Object.keys(asked).length === 0) throw new Error('give objects, packages or requests');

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
async function requestsOf(names) {
  const read = await sqlRows(`SELECT trkorr, strkorr FROM e070 WHERE trkorr IN ( ${listOf(names)} )`, names.length, 0, 'the requests (E070)');
  if (read.refused !== undefined) return read;
  const logged = new Map();
  for (const name of names) {
    const row = read.rows.find((each) => cell(each, 'TRKORR') === name);
    const parent = row === undefined ? '' : cell(row, 'STRKORR');
    logged.set(name, parent === '' ? name : parent);
  }
  return { logged, incomplete: read.incomplete };
}

const LOG = 'the modification log (SMODILOG)';
const short = [];
const rows = [];
/** The names asked for that a read shows no row of; where that read is short, a name without a row may still have one. */
const absent = [];

/** Takes one read of the log for `names`: its rows not taken yet, and the names `holds` finds in none of them. */
function take(read, names, holds) {
  if (read.refused !== undefined) throw lacking(LOG, [`the SQL read (HandlerGetData: start the server with --enable-data-tools; ${read.refused})`]);
  if (read.incomplete !== undefined) short.push(read.incomplete);
  else absent.push(...names.filter((name) => !read.rows.some((row) => holds(row, name))));
  rows.push(...read.rows);
}

if (asked.objects !== undefined) {
  const names = asked.objects;
  const read = await sqlRows(`${selectOf('')} FROM smodilog WHERE obj_name IN ( ${listOf(names)} ) OR main_prog IN ( ${listOf(names)} )`, names.length * 20, 0, LOG);
  take(read, names, (row, name) => cell(row, 'OBJ_NAME') === name || cell(row, 'MAIN_PROG') === name);
}
if (asked.packages !== undefined) {
  const names = asked.packages;
  const join = "FROM smodilog AS s INNER JOIN tadir AS t ON t~pgmid = 'R3TR' AND t~object = s~obj_type AND t~obj_name = s~obj_name";
  const read = await sqlRows(`${selectOf('s~')}, t~devclass ${join} WHERE t~devclass IN ( ${listOf(names)} )`, names.length * 50, 0, LOG);
  take(read, names, (row, name) => cell(row, 'DEVCLASS') === name);
}
if (asked.requests !== undefined) {
  const names = asked.requests;
  const requests = await requestsOf(names);
  if (requests.refused !== undefined) take(requests, names, () => false);
  const read = await sqlRows(`${selectOf('')} FROM smodilog WHERE trkorr IN ( ${listOf([...new Set(requests.logged.values())])} )`, names.length * 20, 0, LOG);
  // A request E070 was read short for may be a task whose request is not known.
  take(requests.incomplete === undefined ? read : { ...read, incomplete: [requests.incomplete, read.incomplete].filter((each) => each !== undefined).join('; ') }, names, (row, name) => cell(row, 'TRKORR') === requests.logged.get(name));
}
/** The log's rows, each once: a change two arguments find is one change. */
const once = new Map(rows.map((row) => [JSON.stringify([...COLUMNS, ...ATTRIBUTES].map((column) => cell(row, column))), row]));
const objects = objectsOf([...once.values()]);
return answerOf({
  objects,
  ...(absent.length === 0 ? {} : { absent }),
  changes: objects.reduce((sum, object) => sum + object.changes.length, 0),
  note_corrections: objects.reduce((sum, object) => sum + object.note_corrections, 0),
  without_request: objects.reduce((sum, object) => sum + object.changes.filter((change) => change.request === undefined).length, 0),
  ...(short.length === 0 ? {} : { incomplete: short }),
  routes: ['sql'],
});

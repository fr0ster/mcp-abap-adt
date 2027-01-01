/**
 * @script read-callers
 * @description Reads who calls function modules, customer exits included, and where messages are
 * sent, from SAP's cross-reference index, which holds uses the where-used list does not answer:
 * the callers, each include with its programs; returns { summary, data }.
 * @input {
 *   "type": "object",
 *   "description": "Reads who calls function modules and where messages are sent, from SAP's cross-reference index (table CROSS: type F for CALL FUNCTION and CALL CUSTOMER-FUNCTION, type N for a MESSAGE statement), with the SQL read where the server serves it (--enable-data-tools; else it says so): each include that calls a module or sends a message, with the programs that include it (D010INC). Use it for the callers of a customer exit (EXIT_<program>_<number>), whose where-used list SAP refuses, and, beside the where-used list of one message (HandlerSearch where_used, MSAG/NN), for where a message is sent as the index records it. A call by a name held in a variable, and a message whose class or number is held in a variable, are uses the index does not name. No source is searched: the index can miss a customer exit's CALL CUSTOMER-FUNCTION, and the answer names the script that searches the source, workaround/search-exit-callers-in-source.js, a heavy operation. Creates nothing.",
 *   "properties": {
 *     "modules": {"type": "array", "items": {"type": "string"}, "description": "With modules: the function modules, by name (a group is never needed)."},
 *     "messages": {"type": "array", "items": {"type": "object", "properties": {"class": {"type": "string"}, "number": {"type": ["integer", "string"]}}, "required": ["class", "number"]}, "description": "With messages: the messages, each { class, number }: its message class and its number (up to three digits)."}
 *   },
 *   "anyOf": [{"required": ["modules"]}, {"required": ["messages"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "JSON { summary, data }; data holds modules and messages, summary the rest with the length of each list under its name, what is incomplete first. Together they are { callers_from?, modules: [{ module, callers: [{ include, programs }] }], messages: [{ class, number, callers: [{ include, programs }] }], absent?, incomplete? }: each module and each message asked for, with each include whose code calls the module or sends the message, by name, and the programs that include it (a main program, a function group's SAPL program, a class pool), the include itself where no program includes it; a message's number has three digits; callers_from, first, only where a customer exit was asked for: that its callers come from the index alone, no source search ran (the index can miss a call), and the script that searches its program's source, a heavy operation to run only after asking the user; absent names each module, and each message as <class> <number>, the index holds no use of; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "callers_from": {"type": "string"},
 *         "routes": {"type": "array", "items": {"enum": ["sql"]}},
 *         "absent": {"type": "array"},
 *         "incomplete": {"type": "array"},
 *         "modules": {"type": "integer"},
 *         "messages": {"type": "integer"}
 *       },
 *       "required": ["routes"]
 *     },
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads who calls function modules and customer exits, and where messages are sent, from SAP's cross-reference index: each include and its programs.
 * @calls HandlerGetData
 * @route sql: tool HandlerGetData
 * @kind onprem
 * @needs datapreview/freestyle
 * @tables CROSS, D010INC
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The lists of the result, which `data` holds. */
const LISTS = ['modules', 'messages'];

/**
 * The answer (the library README, "What a script answers"): `data` the
 * lists, `summary` what the reads left out first, then the run's facts and
 * the length of each list. The run places it by its size.
 */
function answered({ incomplete, ...result }) {
  const summary = { ...(incomplete === undefined ? {} : { incomplete }) };
  const data = {};
  for (const [field, value] of Object.entries(result)) {
    if (LISTS.includes(field)) {
      data[field] = value;
      summary[field] = value.length;
    } else if (value !== undefined) summary[field] = value;
  }
  return { summary, data };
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

const names = [];
for (const [at, each] of (args.modules ?? []).entries()) {
  const name = String(each ?? '').trim().toUpperCase();
  if (!plainName(name, 30)) throw new Error(`modules[${at}] must be a function module name: letters, digits, _, / and $, at most 30`);
  if (!names.includes(name)) names.push(name);
}

/** Whether `text` holds only the digits 0 to 9, at least one. */
function digits(text) {
  if (text === '') return false;
  for (const character of text) if (character < '0' || character > '9') return false;
  return true;
}

/**
 * The messages asked for, checked, each once: its class upper case, its
 * number three digits, and its name in the index — the class filled with
 * blanks to the 20 characters of a message class, then the number, as
 * CROSS keeps a message (type N). The read asks for `<class>%<number>`, a
 * pattern without the blanks, which the SQL read does not keep inside a
 * literal (measured on premise: the name with its blanks matched no row),
 * and keeps the rows whose name is the message's exactly.
 */
const messages = [];
for (const [at, each] of (args.messages ?? []).entries()) {
  const messageClass = String(each?.class ?? '').trim().toUpperCase();
  if (!plainName(messageClass, 20)) throw new Error(`messages[${at}].class must be a message class: letters, digits, _, / and $, at most 20`);
  const written = String(each?.number ?? '').trim();
  if (!digits(written) || written.length > 3) throw new Error(`messages[${at}].number must be a message number: one to three digits`);
  const number = written.padStart(3, '0');
  if (!messages.some((message) => message.class === messageClass && message.number === number)) {
    messages.push({ class: messageClass, number, name: `${messageClass.padEnd(20, ' ')}${number}` });
  }
}
if (names.length === 0 && messages.length === 0) throw new Error('give modules or messages: a function module or a message, at least one');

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


// ---- the index ---------------------------------------------------------------

/** `text` as a literal of SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** A list of values as SQL writes it. */
const listOf = (values) => values.map(literal).join(', ');

const INDEX = 'the cross-reference index (CROSS)';
const MESSAGES = 'the cross-reference index (CROSS) of the messages';
// The modules' calls and the messages' uses: two reads side by side, each where asked for.
const [calls, sent] = await Promise.all([
  names.length === 0 ? { rows: [] } : sqlRows(`SELECT name, include FROM cross WHERE type = 'F' AND name IN ( ${listOf(names)} )`, names.length * 10, 0, INDEX),
  messages.length === 0
    ? { rows: [] }
    : sqlRows(
        `SELECT name, include FROM cross WHERE type = 'N' AND ( ${messages.map((message) => `name LIKE ${literal(`${message.class}%${message.number}`)}`).join(' OR ')} )`,
        messages.length * 10,
        Math.min(1, mcp.parallelCalls - 1),
        MESSAGES,
      ),
]);
for (const read of [calls, sent]) {
  if (read.refused !== undefined) throw lacking(INDEX, [`the SQL read (HandlerGetData: start the server with --enable-data-tools; ${read.refused})`]);
}
const short = [calls, sent].filter((read) => read.incomplete !== undefined).map((read) => read.incomplete);
// A pattern also matches another class's message: only the asked names stay.
const sentRows = sent.rows.filter((row) => messages.some((message) => message.name === cell(row, 'NAME')));
const includes = [...new Set([...calls.rows, ...sentRows].map((row) => cell(row, 'INCLUDE')).filter((include) => include !== ''))].sort();
const programs = new Map(includes.map((include) => [include, []]));
if (includes.length > 0) {
  const PROGRAMS = 'the programs of the calling includes (D010INC)';
  const masters = await sqlRows(`SELECT master, include FROM d010inc WHERE include IN ( ${listOf(includes)} )`, includes.length * 2, 0, PROGRAMS);
  if (masters.refused !== undefined) short.push(masters.refused);
  if (masters.incomplete !== undefined) short.push(masters.incomplete);
  for (const row of masters.rows ?? []) {
    const listed = programs.get(cell(row, 'INCLUDE'));
    const master = cell(row, 'MASTER');
    if (listed !== undefined && master !== '' && !listed.includes(master)) listed.push(master);
  }
}

/** The includes of `rows` that name `name`, each with the programs that include it. */
function callersOf(rows, name) {
  return [...new Set(rows.filter((row) => cell(row, 'NAME') === name).map((row) => cell(row, 'INCLUDE')))]
    .filter((include) => include !== '')
    .sort()
    .map((include) => {
      const listed = (programs.get(include) ?? []).sort();
      return { include, programs: listed.length === 0 ? [include] : listed };
    });
}

/** The library script that searches a customer exit's program source for its calls: a heavy operation, run only on the user's word. */
const SOURCE_SEARCH_URI = 'mcp-abap://library/workaround/search-exit-callers-in-source.js';

/** Whether `name` is a customer exit's function: EXIT_<program>_<number>, the number three digits. */
function isCustomerExit(name) {
  const end = name.lastIndexOf('_');
  const number = name.slice(end + 1);
  const digitsOnly = number.length === 3 && [...number].every((character) => character >= '0' && character <= '9');
  return name.startsWith('EXIT_') && digitsOnly && end > 'EXIT_'.length;
}

/**
 * What the answer says first where customer exits were asked for: their
 * callers come from SAP's cross-reference index alone, no source search ran,
 * and the script that searches the source, a heavy operation.
 */
function callersFromWords(exits) {
  return `the callers of ${exits.join(', ')} come from SAP's cross-reference index (CROSS) alone: no source search ran, and the index can miss a CALL CUSTOMER-FUNCTION call. ${SOURCE_SEARCH_URI} with args { exits: [${exits.map((exit) => `'${exit}'`).join(', ')}] } searches each exit's program source for its calls: a heavy operation (it reads every include of the program; minutes on a large program), so ask the user for confirmation before running it`;
}

const modules = names.map((module) => ({ module, callers: callersOf(calls.rows, module) }));
const sending = messages.map((message) => ({ class: message.class, number: message.number, callers: callersOf(sentRows, message.name) }));
// Where a read is short, a module or a message without a row may still have one.
const absent = [
  ...(calls.incomplete === undefined ? modules.filter((module) => module.callers.length === 0).map((module) => module.module) : []),
  ...(sent.incomplete === undefined ? sending.filter((message) => message.callers.length === 0).map((message) => `${message.class} ${message.number}`) : []),
];
const exitsAsked = names.filter(isCustomerExit);
return answered({
  ...(exitsAsked.length === 0 ? {} : { callers_from: callersFromWords(exitsAsked) }),
  ...(names.length === 0 ? {} : { modules }),
  ...(messages.length === 0 ? {} : { messages: sending }),
  ...(absent.length === 0 ? {} : { absent }),
  ...(short.length === 0 ? {} : { incomplete: short }),
  routes: ['sql'],
});

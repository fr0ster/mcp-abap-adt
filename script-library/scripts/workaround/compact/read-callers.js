/**
 * @script read-callers
 * @description Reads who calls function modules and customer exits (EXIT_<program>_<number>: CALL FUNCTION, CALL CUSTOMER-FUNCTION) and where messages are sent (MESSAGE <type><number>(<class>)),
 * from SAP's cross-reference index, where the where-used list refuses a customer exit, and beside the where-used list of one message (HandlerSearch where_used, MSAG/NN): the callers, each include with its programs; stores each module and message in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads who calls function modules and where messages are sent, from SAP's cross-reference index (table CROSS: type F for CALL FUNCTION and CALL CUSTOMER-FUNCTION, type N for a MESSAGE statement), with the SQL read where the server serves it (--enable-data-tools; else it says so): each include that calls a module or sends a message, with the programs that include it (D010INC). Use it for the callers of a customer exit (EXIT_<program>_<number>), whose where-used list SAP refuses, and, beside the where-used list of one message (HandlerSearch where_used, MSAG/NN), for where a message is sent as the index records it. A call by a name held in a variable, and a message whose class or number is held in a variable, are uses the index does not name. A customer exit the index holds no call of is searched in its program's source (HandlerSearch search_source: the program, or a SAPL program's function group, with every include its source names, for CALL CUSTOMER-FUNCTION '<number>', which the index does not always record, measured on premise): one search per program, reading each of its includes, so a large program takes minutes; an exit the index holds a call of is not searched. Creates nothing.",
 *   "properties": {
 *     "modules": {"type": "array", "items": {"type": "string"}, "description": "With modules: the function modules, by name (a group is never needed)."},
 *     "messages": {"type": "array", "items": {"type": "object", "properties": {"class": {"type": "string"}, "number": {"type": ["integer", "string"]}}, "required": ["class", "number"]}, "description": "With messages: the messages, each { class, number }: its message class and its number (up to three digits)."}
 *   },
 *   "anyOf": [{"required": ["modules"]}, {"required": ["messages"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { modules: [{ module, callers: [{ include, programs }] }], messages: [{ class, number, callers: [{ include, programs }] }], absent?, incomplete? }: each module and each message asked for, with each include whose code calls the module or sends the message, by name, and the programs that include it (a main program, a function group's SAPL program, a class pool), the include itself where no program includes it; a message's number has three digits; absent names each module, and each message as <class> <number>, the index holds no use of, a customer exit only where its program's source was searched whole and holds no call of it either; incomplete is there only when an SQL read served fewer rows than SAP counts, or a source search was refused or left a source unread, a line for each such read, and the result is then not all there is. It is stored unit by unit, each module and each message a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with HandlerResource read; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "absent": {"type": "array"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored"]
 * }
 * @purpose Reads who calls function modules and customer exits, and where messages are sent, from SAP's cross-reference index: each include and its programs.
 * @calls HandlerGetData
 * @calls HandlerSearch search_source
 * @calls HandlerResource write
 * @route sql: tool HandlerGetData, tool HandlerSearch
 * @kind onprem
 * @needs datapreview/freestyle
 * @tables CROSS, D010INC
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-callers';

/** The units the result is stored in: one function module's callers, or one message's senders, each. */
const UNITS = {
  modules: {
    list: true,
    unit: (module) => `FUNC ${module.module}`,
    holds: (module) => `the callers of function module ${module.module}: ${module.callers.length} includes`,
  },
  messages: {
    list: true,
    unit: (message) => `MESSAGE ${message.class} ${message.number}`,
    holds: (message) => `where message ${message.class} ${message.number} is sent: ${message.callers.length} includes`,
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

// ---- the source: CALL CUSTOMER-FUNCTION, which the index may not record -------

/**
 * A customer exit's program and number: EXIT_<program>_<number>, the number
 * three digits, as CALL CUSTOMER-FUNCTION '<number>' in <program> calls it;
 * `undefined` for any other module.
 */
function customerExitOf(name) {
  const end = name.lastIndexOf('_');
  const number = name.slice(end + 1);
  const program = name.slice('EXIT_'.length, end);
  if (!name.startsWith('EXIT_') || number.length !== 3 || !digits(number) || program === '') return undefined;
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
 * Where the index holds no call of a customer exit, its calls in its
 * program's source: one search of the program with every include its source
 * names, for CALL CUSTOMER-FUNCTION, per program (each include read once: a
 * large program takes minutes, so an exit the index answers is not searched).
 * Each hit whose number is an exit asked for is a caller row of that exit; a
 * search refused, or one that left a source unread, is a line of
 * `incomplete`.
 */
const exits = new Map();
for (const name of names) {
  const exit = customerExitOf(name);
  if (exit === undefined || calls.rows.some((row) => cell(row, 'NAME') === name)) continue;
  if (!exits.has(exit.program)) exits.set(exit.program, new Map());
  exits.get(exit.program).set(exit.number, name);
}
const searched = new Set();
const sourceRows = [];
for (const [program, numbers] of exits) {
  const target = searchTargetOf(program);
  const what = `the source of ${program} with its includes (HandlerSearch search_source, ${CUSTOMER_FUNCTION})`;
  const answer = await mcp.call('HandlerSearch', { action: 'search_source', query: CUSTOMER_FUNCTION, source_objects: [{ object_adt_type: target.object_type, object_name: target.object_name }], exclude_comments: true, answer: 'snippets', detail: 'medium' }, { session: 0 });
  const found = tableOf(answer);
  if (found.refused !== undefined) {
    short.push(`${what}: the search was refused: ${found.refused}`);
    continue;
  }
  const unread = found.unread ?? [];
  if (unread.length > 0 || found.truncated?.by_unread === true) {
    short.push(`${what}: ${unread.length} sources could not be read and were not searched${unread.length === 0 ? '' : `: ${unread.map((source) => source.object_name).join(', ')}`}`);
  } else {
    searched.add(program);
  }
  for (const hit of found.results ?? []) {
    const module = numbers.get(calledNumberOf(hit.snippet));
    const include = String(hit.include ?? hit.object_name ?? '');
    if (module !== undefined && include !== '') sourceRows.push({ NAME: module, INCLUDE: include });
  }
}
calls.rows = [...calls.rows, ...sourceRows];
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

const modules = names.map((module) => ({ module, callers: callersOf(calls.rows, module) }));
const sending = messages.map((message) => ({ class: message.class, number: message.number, callers: callersOf(sentRows, message.name) }));
// Where a read is short, a module or a message without a row may still have one.
const absent = [
  // A customer exit is absent only where its program's source was searched whole.
  ...(calls.incomplete === undefined
    ? modules
        .filter((module) => module.callers.length === 0)
        .filter((module) => customerExitOf(module.module) === undefined || searched.has(customerExitOf(module.module).program))
        .map((module) => module.module)
    : []),
  ...(sent.incomplete === undefined ? sending.filter((message) => message.callers.length === 0).map((message) => `${message.class} ${message.number}`) : []),
];
return stored({
  ...(names.length === 0 ? {} : { modules }),
  ...(messages.length === 0 ? {} : { messages: sending }),
  ...(absent.length === 0 ? {} : { absent }),
  ...(short.length === 0 ? {} : { incomplete: short }),
});

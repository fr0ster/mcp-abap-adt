/**
 * @script search-exit-callers-in-source
 * @description Searches the source of a customer exit's program, every include of it, for the
 * calls of the exit, which SAP's cross-reference index can miss: a heavy operation, minutes on a
 * large program, run only after the user confirmed it; returns { summary, data }.
 * @input {
 *   "type": "object",
 *   "description": "A heavy operation: ask the user for confirmation before running it. It reads every include of each program, so a large program takes minutes (about five for SAPMM06E, measured on premise). For each customer exit (EXIT_<program>_<number>) it searches its program's source (HandlerSearch search_source: the program, or a SAPL program's function group, with every include its source names) for CALL CUSTOMER-FUNCTION '<number>', one search per program, and answers each include whose statement names the exit's number, a comment left out. Use it where read-callers.js or read-enhancements.js, which read SAP's cross-reference index alone, answer no caller of an exit, or to check what the index answered: the index does not always record a CALL CUSTOMER-FUNCTION (measured on premise). Creates nothing.",
 *   "properties": {
 *     "exits": {"type": "array", "items": {"type": "string"}, "description": "The customer exits, each by its function's name EXIT_<program>_<number>, the number three digits."}
 *   },
 *   "required": ["exits"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "JSON { summary, data }; data holds exits, summary the rest with the length of each list under its name, what is incomplete first. Together they are { exits: [{ exit, program, callers: [{ include, programs }] }], absent?, incomplete? }: each exit asked for, with its program and each include whose source calls it by CALL CUSTOMER-FUNCTION, with the program it was searched in; absent names each exit whose program's source was searched whole and holds no call of it; incomplete is there only when a search was refused or left a source unread, a line for each such search, and the result is then not all there is.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "routes": {"type": "array", "items": {"enum": ["adt"]}},
 *         "absent": {"type": "array"},
 *         "incomplete": {"type": "array"},
 *         "exits": {"type": "integer"}
 *       },
 *       "required": ["routes"]
 *     },
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Searches a customer exit's program source, every include, for its CALL CUSTOMER-FUNCTION calls: a heavy operation, run only after asking the user.
 * @calls HandlerSearch search_source
 * @route adt: tool HandlerSearch
 * @kind onprem
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The lists of the result, which `data` holds. */
const LISTS = ['exits'];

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

// ---- the exits ---------------------------------------------------------------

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

const asked = [];
for (const [at, each] of (args.exits ?? []).entries()) {
  const name = String(each ?? '').trim().toUpperCase();
  if (!plainName(name, 30) || customerExitOf(name) === undefined) throw new Error(`exits[${at}] must be a customer exit's function: EXIT_<program>_<number>, the number three digits`);
  if (!asked.includes(name)) asked.push(name);
}
if (asked.length === 0) throw new Error('give exits: a customer exit, at least one');

// ---- calls -----------------------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** What a search answered: its data, or, where it answered none, the words of the refusal. */
function searchOf(answer) {
  const text = textOf(answer);
  const refused = (words) => ({ refused: words.split('\n').join(' ').trim() });
  if (answer.isError) return refused(text);
  const structured = answer.structuredContent?.answer;
  if (structured !== undefined && structured.kind !== 'unstructured') {
    return structured.kind === 'answer' ? structured.data : refused(JSON.stringify(structured.errors ?? structured));
  }
  return text.startsWith('{') ? JSON.parse(text) : refused(text);
}

// ---- the source: CALL CUSTOMER-FUNCTION ------------------------------------------

/** What the search reads for `program`: a function group's SAPL program as its group, else the program. */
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

/** The exits asked for, by program: number → name. */
const byProgram = new Map();
for (const name of asked) {
  const exit = customerExitOf(name);
  if (!byProgram.has(exit.program)) byProgram.set(exit.program, new Map());
  byProgram.get(exit.program).set(exit.number, name);
}

/**
 * One search of each program with every include its source names, for
 * CALL CUSTOMER-FUNCTION (each include read once, so a large program takes
 * minutes). Each hit whose number is an exit asked for is a caller of that
 * exit; a search refused, or one that left a source unread, is a line of
 * `incomplete`, and its exits are then not absent.
 */
const short = [];
const searched = new Set();
const callers = new Map(asked.map((name) => [name, new Set()]));
for (const [program, numbers] of byProgram) {
  const target = searchTargetOf(program);
  const what = `the source of ${program} with its includes (HandlerSearch search_source, ${CUSTOMER_FUNCTION})`;
  const answer = await mcp.call('HandlerSearch', { action: 'search_source', query: CUSTOMER_FUNCTION, source_objects: [{ object_adt_type: target.object_type, object_name: target.object_name }], exclude_comments: true, lines_before: 0, lines_after: 0, answer: 'snippets', detail: 'medium' }, { session: 0 });
  const found = searchOf(answer);
  if (found.refused !== undefined) {
    short.push(`${what}: the search was refused: ${found.refused}`);
    continue;
  }
  const unread = found.unread ?? [];
  const without = found.not_searched ?? [];
  if (without.length > 0) {
    short.push(`${what}: not searched: ${without.map((each) => `${each.what}: ${each.why}`).join('; ')}`);
  } else if (unread.length > 0 || found.truncated?.by_unread === true) {
    short.push(`${what}: ${unread.length} sources could not be read and were not searched${unread.length === 0 ? '' : `: ${unread.map((source) => source.object_name).join(', ')}`}`);
  } else {
    searched.add(program);
  }
  for (const hit of found.results ?? []) {
    const name = numbers.get(calledNumberOf(hit.snippet));
    const include = String(hit.include ?? hit.object_name ?? '');
    if (name !== undefined && include !== '') callers.get(name).add(include);
  }
}

const exits = asked.map((name) => {
  const { program } = customerExitOf(name);
  return { exit: name, program, callers: [...callers.get(name)].sort().map((include) => ({ include, programs: [program] })) };
});
const absent = exits.filter((exit) => exit.callers.length === 0 && searched.has(exit.program)).map((exit) => exit.exit);
return answered({
  exits,
  ...(absent.length === 0 ? {} : { absent }),
  ...(short.length === 0 ? {} : { incomplete: short }),
  routes: ['adt'],
});

/**
 * @script search-exit-callers-in-source
 * @description Searches the source of a customer exit's program (EXIT_<program>_<number>), every include of it, for CALL CUSTOMER-FUNCTION '<number>', which SAP's cross-reference index can miss:
 * a heavy operation, minutes on a large program, run only after the user confirmed it; stores each exit in a session resource, returns the index and counts.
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
 *   "description": "The result, JSON { exits: [{ exit, program, callers: [{ include, programs }] }], absent?, incomplete? }: each exit asked for, with its program and each include whose source calls it by CALL CUSTOMER-FUNCTION, with the program it was searched in; absent names each exit whose program's source was searched whole and holds no call of it; incomplete is there only when a search was refused or left a source unread, a line for each such search, and the result is then not all there is. It is stored unit by unit, each exit a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with HandlerResource read; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result are answered beside.",
 *   "properties": {
 *     "routes": {"type": "array", "items": {"enum": ["adt"]}},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "absent": {"type": "array"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["routes", "stored_in", "resources", "next", "counts", "stored"]
 * }
 * @purpose Searches a customer exit's program source, every include, for its CALL CUSTOMER-FUNCTION calls: a heavy operation, run only after asking the user.
 * @calls HandlerSearch search_source
 * @calls HandlerResource write
 * @route adt: tool HandlerSearch
 * @kind onprem
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'search-exit-callers-in-source';

/** The units the result is stored in: one customer exit's callers, each. */
const UNITS = {
  exits: {
    list: true,
    unit: (exit) => `FUNC ${exit.exit}`,
    holds: (exit) => `the calls of customer exit ${exit.exit} in the source of ${exit.program}: ${exit.callers.length} includes`,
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
  const answer = await mcp.call('HandlerSearch', { action: 'search_source', query: CUSTOMER_FUNCTION, source_objects: [{ object_adt_type: target.object_type, object_name: target.object_name }], exclude_comments: true, answer: 'snippets', detail: 'medium' }, { session: 0 });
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
return stored({
  exits,
  ...(absent.length === 0 ? {} : { absent }),
  ...(short.length === 0 ? {} : { incomplete: short }),
  routes: ['adt'],
});

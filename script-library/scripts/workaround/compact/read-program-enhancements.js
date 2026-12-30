/**
 * @script read-program-enhancements
 * @description Reads every enhancement of a program from SAP's tables in a few SQL reads, which ADT
 * gives only include by include: its enhancement implementations and its customer exits; stores each program in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads the enhancements of programs from SAP's tables, with the SQL read where the server serves it (--enable-data-tools; else it says so and reads nothing), in a few reads whatever the program's size: ADT reads a program's enhancements only include by include (HandlerRead PROGRAM part enhancements with include_nested: one request for each include, minutes for a large module pool). For each program: every enhancement implementation hooked into it, explicit or implicit (ENHINCINX by main program), with its package (TADIR) and its kind (ENHHEADER); and its customer exits, each function EXIT_<program>_<number> with its SAP enhancement (MODSAP) and the projects that hold it with their status (MODACT, MODATTR). BAdI calls (GET BADI, CL_EXITHANDLER) are in the source, not in these tables: search the includes for them. Creates nothing.",
 *   "properties": {
 *     "programs": {"type": "array", "items": {"type": "string"}, "description": "The main programs, by name: a module pool, a report, a function group's SAPL program."}
 *   },
 *   "required": ["programs"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { programs: [{ program, implementations: [{ enhancement, package?, kind?, point, mode, include }], exits: [{ function, enhancement, projects: [{ project, status, active }] }] }], absent?, incomplete? }: each program asked for with each enhancement implementation hooked into it — its name, its package where the object directory holds it, its kind as ENHHEADER keeps it (HOOK_IMPL a source code plug-in, BADI_IMPL a BAdI implementation …), point the place it is hooked into as SAP names it (\\PR:<program>\\EX:<point> an explicit enhancement point or section, \\PR:<program>\\FO:<form>\\SE:BEGIN an implicit one at a form's start …), mode as SAP keeps it (S static, D dynamic), include the enhancement's include — and each customer exit of the program (MODSAP type E), with its SAP enhancement and each project that holds it, active where MODATTR has status A; the code of an implementation is read with HandlerRead ENHANCEMENT_IMPLEMENTATION, and a customer exit's code and callers with read-enhancements; absent names each program the tables hold no enhancement of; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. It is stored unit by unit, each program a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with HandlerResource read; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result are answered beside.",
 *   "properties": {
 *     "routes": {"type": "array", "items": {"enum": ["sql"]}},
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
 * @purpose Reads every enhancement of a program in a few SQL reads: its enhancement implementations (explicit and implicit) and its customer exits with their projects.
 * @calls HandlerGetData
 * @calls HandlerResource write
 * @route sql: tool HandlerGetData
 * @kind onprem
 * @needs datapreview/freestyle
 * @tables ENHHEADER, ENHINCINX, MODACT, MODATTR, MODSAP, TADIR
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-program-enhancements';

/** The units the result is stored in: one program, each. */
const UNITS = {
  programs: {
    list: true,
    unit: (program) => program.program,
    holds: (program) => `the enhancements of ${program.program}: ${program.implementations.length} enhancement implementations, ${program.exits.length} customer exits`,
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


const names = namesOf('programs', 40, 'a program name');
if (names.length === 0) throw new Error('programs must name one, at least');

// ---- the tables ------------------------------------------------------------------

/** `text` as a literal of SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** A list of values as SQL writes it. */
const listOf = (values) => values.map(literal).join(', ');

const asked = listOf(names);
const hooked = `SELECT enhname FROM enhincinx WHERE programname IN ( ${asked} )`;
// Each customer exit's function is EXIT_<program>_<number>; `_` in LIKE is any
// one character, so the exact prefix is checked on each row.
const exitsLike = names.map((name) => `member LIKE ${literal(`EXIT_${name}_%`)}`).join(' OR ');
const exitsOf = `SELECT name FROM modsap WHERE typ = 'E' AND ( ${exitsLike} )`;
const READS = [
  ['inx', `SELECT programname, enhname, version, full_name, enhmode, enhinclude FROM enhincinx WHERE programname IN ( ${asked} )`, 'the enhancement implementations hooked into the programs (ENHINCINX)'],
  ['tadir', `SELECT obj_name, devclass FROM tadir WHERE pgmid = 'R3TR' AND object = 'ENHO' AND obj_name IN ( ${hooked} )`, 'their packages (TADIR)'],
  ['header', `SELECT enhname, version, enhtooltype FROM enhheader WHERE enhname IN ( ${hooked} )`, 'their kinds (ENHHEADER)'],
  ['modsap', `SELECT name, member FROM modsap WHERE typ = 'E' AND ( ${exitsLike} )`, "the programs' customer exits (MODSAP)"],
  ['modact', `SELECT name, member FROM modact WHERE member IN ( ${exitsOf} )`, 'the projects holding their enhancements (MODACT)'],
  ['modattr', `SELECT name, status FROM modattr WHERE name IN ( SELECT name FROM modact WHERE member IN ( ${exitsOf} ) )`, "the projects' status (MODATTR)"],
];
const TABLES = 'the tables of enhancements (ENHINCINX, ENHHEADER, MODSAP, MODACT, MODATTR)';
// A few reads, one after another on the run's session.
const read = [];
for (const [, sql, what] of READS) read.push(await sqlRows(sql, names.length * 20, 0, what));
const short = [];
const rows = {};
for (const [at, [key]] of READS.entries()) {
  const each = read[at];
  if (each.refused !== undefined && at === 0) {
    throw lacking(TABLES, [`the SQL read (HandlerGetData: start the server with --enable-data-tools; ${each.refused})`, `the ADT read of each include's enhancements (HandlerRead PROGRAM part enhancements with include_nested), one request for each include`]);
  }
  if (each.refused !== undefined) short.push(each.refused);
  if (each.incomplete !== undefined) short.push(each.incomplete);
  rows[key] = each.rows ?? [];
}

/** An active row where the table holds an active one, else the first: ENHINCINX and ENHHEADER keep a version each. */
function preferActive(list, key) {
  const chosen = new Map();
  for (const row of list) {
    const name = cell(row, key);
    const held = chosen.get(name);
    if (held === undefined || (cell(held, 'VERSION') !== 'A' && cell(row, 'VERSION') === 'A')) chosen.set(name, row);
  }
  return chosen;
}

const packages = new Map(rows.tadir.map((row) => [cell(row, 'OBJ_NAME'), cell(row, 'DEVCLASS')]));
const kinds = preferActive(rows.header, 'ENHNAME');
const programs = names.map((program) => {
  const points = rows.inx.filter((row) => cell(row, 'PROGRAMNAME') === program);
  const seen = new Set();
  const implementations = [];
  for (const row of points) {
    const enhancement = cell(row, 'ENHNAME');
    const point = cell(row, 'FULL_NAME');
    // One entry per implementation and place; another version of it is the same.
    if (seen.has(`${enhancement} ${point}`)) continue;
    seen.add(`${enhancement} ${point}`);
    const own = { enhancement };
    if (packages.has(enhancement)) own.package = packages.get(enhancement);
    const kind = cell(kinds.get(enhancement), 'ENHTOOLTYPE');
    if (kind !== '') own.kind = kind;
    own.point = point;
    own.mode = cell(row, 'ENHMODE');
    own.include = cell(row, 'ENHINCLUDE');
    implementations.push(own);
  }
  implementations.sort((first, second) => first.enhancement.localeCompare(second.enhancement) || first.point.localeCompare(second.point));
  const prefix = `EXIT_${program}_`;
  const exits = rows.modsap
    .filter((row) => cell(row, 'MEMBER').startsWith(prefix))
    .map((row) => {
      const enhancement = cell(row, 'NAME');
      const projects = rows.modact
        .filter((each) => cell(each, 'MEMBER') === enhancement)
        .map((each) => cell(each, 'NAME'))
        .filter((project, at, all) => project !== '' && all.indexOf(project) === at)
        .sort()
        .map((project) => {
          const status = cell(rows.modattr.find((one) => cell(one, 'NAME') === project) ?? {}, 'STATUS');
          return { project, status, active: status === 'A' };
        });
      return { function: cell(row, 'MEMBER'), enhancement, projects };
    })
    .sort((first, second) => first.function.localeCompare(second.function));
  return { program, implementations, exits };
});
// Where a read is short, a program without a row may still have one.
const absent = short.length === 0 ? programs.filter((each) => each.implementations.length === 0 && each.exits.length === 0).map((each) => each.program) : [];
return stored({
  programs,
  ...(absent.length === 0 ? {} : { absent }),
  ...(short.length === 0 ? {} : { incomplete: short }),
  routes: ['sql'],
});

/**
 * @script read-program-enhancements
 * @description Reads every enhancement of a program from SAP's tables in a few SQL reads, which ADT
 * gives only include by include: its enhancement implementations and its customer exits, those of some packages alone when asked;
 * returns { summary, data }.
 * @input {
 *   "type": "object",
 *   "description": "Reads the enhancements of programs from SAP's tables, with the SQL read where the server serves it (--enable-data-tools; else it says so and reads nothing), in a few reads whatever the program's size: ADT reads a program's enhancements only include by include (HandlerRead PROGRAM part enhancements with include_nested: one request for each include, minutes for a large module pool). For each program: every enhancement implementation hooked into it, explicit or implicit (ENHINCINX by main program), with its package (TADIR) and its kind (ENHHEADER); and its customer exits, each function EXIT_<program>_<number> with its SAP enhancement (MODSAP) and the projects that hold it with their status (MODACT, MODATTR). BAdI calls (GET BADI, CL_EXITHANDLER) are in the source, not in these tables: search the includes for them. Creates nothing.",
 *   "properties": {
 *     "programs": {"type": "array", "items": {"type": "string"}, "description": "The main programs, by name: a module pool, a report, a function group's SAPL program."},
 *     "packages": {"type": "array", "items": {"type": "string"}, "description": "Only the enhancement implementations of these packages, each a name or the start of one with * at its end; left_out counts the others by package. Customer exits have no package and are given all."}
 *   },
 *   "required": ["programs"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "JSON { summary, data }; data holds programs, summary the rest with the length of each list under its name, what is incomplete first. Together they are { programs: [{ program, implementations: [{ enhancement, package?, kind?, point, mode, include }], exits: [{ function, enhancement, projects: [{ project, status, active }] }] }], left_out?, absent?, incomplete? }: each program asked for with each enhancement implementation hooked into it — its name, its package where the object directory holds it, its kind as ENHHEADER keeps it (HOOK_IMPL a source code plug-in, BADI_IMPL a BAdI implementation …), point the place it is hooked into as SAP names it (\\PR:<program>\\EX:<point> an explicit enhancement point or section, \\PR:<program>\\FO:<form>\\SE:BEGIN an implicit one at a form's start …), mode as SAP keeps it (S static, D dynamic), include the enhancement's include — and each customer exit of the program (MODSAP type E), with its SAP enhancement and each project that holds it, active where MODATTR has status A; the code of an implementation is read with HandlerRead ENHANCEMENT_IMPLEMENTATION, and a customer exit's code and callers with read-enhancements; left_out, only with packages, is each package not asked for with the number of its implementations; one whose package is not known is given, never left out; absent names each program the tables hold no enhancement of; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "routes": {"type": "array", "items": {"enum": ["sql"]}},
 *         "left_out": {"type": "object"},
 *         "absent": {"type": "array"},
 *         "incomplete": {"type": "array"},
 *         "programs": {"type": "integer"}
 *       },
 *       "required": ["routes"]
 *     },
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads every enhancement of a program in a few SQL reads: its enhancement implementations (explicit and implicit) and its customer exits with their projects.
 * @calls HandlerGetData
 * @route sql: tool HandlerGetData
 * @kind onprem
 * @needs datapreview/freestyle
 * @tables ENHHEADER, ENHINCINX, MODACT, MODATTR, MODSAP, TADIR
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The lists of the result, which `data` holds. */
const LISTS = ['programs'];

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

/** The packages asked for: a name whole, or its start where `*` ended it. */
const wanted = (args.packages ?? []).map((each, at) => {
  const text = String(each ?? '').trim().toUpperCase();
  const start = text.endsWith('*');
  const name = start ? text.slice(0, -1) : text;
  if (!plainName(name, 30)) throw new Error(`packages[${at}] must be a package name, or its start and *: letters, digits, _, / and $, at most 30`);
  return { name, start };
});

/** Whether an implementation of `name` was asked for: any where no package was named, and one whose package is not known. */
function isWanted(name) {
  if (wanted.length === 0 || name === undefined) return true;
  return wanted.some((each) => (each.start ? name.startsWith(each.name) : name === each.name));
}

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
/** The implementations not asked for, counted by package. */
const leftOut = {};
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
    const home = packages.get(enhancement);
    if (!isWanted(home)) {
      leftOut[home] = (leftOut[home] ?? 0) + 1;
      continue;
    }
    if (home !== undefined) own.package = home;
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
const absent = short.length === 0 ? programs.filter((each) => each.exits.length === 0 && !rows.inx.some((row) => cell(row, 'PROGRAMNAME') === each.program)).map((each) => each.program) : [];
return answered({
  programs,
  ...(Object.keys(leftOut).length === 0 ? {} : { left_out: leftOut }),
  ...(absent.length === 0 ? {} : { absent }),
  ...(short.length === 0 ? {} : { incomplete: short }),
  routes: ['sql'],
});

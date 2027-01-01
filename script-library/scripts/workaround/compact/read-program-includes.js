/**
 * @script read-program-includes
 * @description Reads the includes of a program, every level, from SAP's program index in one SQL
 * read: their number, their count by the start of the name, and the names; returns { summary, data }.
 * @input {
 *   "type": "object",
 *   "description": "Reads the includes of a program from SAP's program index (D010INC) with one SQL read where the server serves it (--enable-data-tools; else it says so and reads nothing): every include the active program was generated with, down to the last, whatever include names it. It says which includes there are, not where each is included, and an include not yet activated into the program is not there. The index also names, for the same program, what is no include of its own: parts of class pools and of enhancement implementations, type groups and system entries; those are counted, not listed. Creates nothing.",
 *   "properties": {
 *     "program": {"type": "string", "description": "The main program, by name: a module pool, a report, a function group's SAPL program."}
 *   },
 *   "required": ["program"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "JSON { summary, data }; summary: incomplete, first, only when the SQL read served fewer rows than SAP counts, and the list is then not all there is; routes; program; includes the number of includes; by_start the includes counted by the first six characters of their names, a start fewer than five share under others; not_includes the other entries of the index, counted: parts (of class pools and enhancement implementations), type_groups, system; absent true where the index names nothing for the program: SAP knows no such active program, or it includes nothing. data: { includes } the names, in order.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "incomplete": {"type": "array"},
 *         "routes": {"type": "array", "items": {"enum": ["sql"]}},
 *         "program": {"type": "string"},
 *         "absent": {"type": "boolean"},
 *         "includes": {"type": "integer"},
 *         "by_start": {"type": "object"},
 *         "not_includes": {"type": "object"}
 *       },
 *       "required": ["routes", "program", "includes"]
 *     },
 *     "data": {"type": "object", "properties": {"includes": {"type": "array", "items": {"type": "string"}}}, "required": ["includes"]}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Lists every include of a program, with their number and their count by the start of the name.
 * @calls HandlerGetData
 * @route sql: tool HandlerGetData
 * @kind onprem
 * @needs datapreview/freestyle
 * @tables D010INC
 * @set compact
 * @group workaround
 */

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

const program = String(args.program ?? '').trim().toUpperCase();
if (!plainName(program, 40)) throw new Error('program must be a program name: letters, digits, _, / and $, at most 40');

const read = await sqlRows(`SELECT include FROM d010inc WHERE master = '${program}'`, 5000, 0, 'the includes (D010INC)');
if (read.refused !== undefined) {
  throw lacking('the program index (D010INC)', [`the SQL read (HandlerGetData: start the server with --enable-data-tools; ${read.refused})`]);
}

/**
 * What an entry of the index is: a part of a class pool or an enhancement
 * (its owner's name filled to 30 characters, then its kind), a type group, a
 * system entry, else an include, whose name has 30 characters at most.
 */
function kindOf(name) {
  if (name.startsWith('<SYS')) return 'system';
  if (name.startsWith('%_C')) return 'type_groups';
  return name.length > 30 ? 'parts' : 'include';
}

const includes = [];
const notIncludes = {};
for (const name of new Set(read.rows.map((row) => cell(row, 'INCLUDE')))) {
  const kind = kindOf(name);
  if (kind === 'include') includes.push(name);
  else notIncludes[kind] = (notIncludes[kind] ?? 0) + 1;
}
includes.sort();
const starts = new Map();
for (const name of includes) starts.set(name.slice(0, 6), (starts.get(name.slice(0, 6)) ?? 0) + 1);
const byStart = Object.fromEntries([...starts].filter(([, count]) => count >= 5));
const others = [...starts.values()].filter((count) => count < 5).reduce((sum, count) => sum + count, 0);
return {
  summary: {
    ...(read.incomplete === undefined ? {} : { incomplete: [read.incomplete] }),
    routes: ['sql'],
    program,
    ...(read.rows.length === 0 && read.incomplete === undefined ? { absent: true } : {}),
    includes: includes.length,
    ...(starts.size === 0 ? {} : { by_start: { ...byStart, ...(others === 0 ? {} : { others }) } }),
    ...(Object.keys(notIncludes).length === 0 ? {} : { not_includes: notIncludes }),
  },
  data: { includes },
};

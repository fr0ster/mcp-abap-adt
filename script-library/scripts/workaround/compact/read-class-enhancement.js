/**
 * @script read-class-enhancement
 * @description Reads the code of class enhancements, which ADT does not serve — every
 * include of each: E, EIMP and each EMnnn — by enhancement or by the class
 * they enhance; stores each include in a session resource, returns the index.
 * @input {
 *   "type": "object",
 *   "description": "Reads the code of class enhancements — which ADT does not serve. Where the run's RFC destination allows RPY_PROGRAM_READ, each include is read with it, no class created: the includes listed in TRDIR by the SQL read where it is served, else E, EIMP and EM001, EM002, … in turn until one is not found. Else through a temporary helper class, only where the server allows temporary objects (--allow-workaround; else it says so and creates nothing): creates it in the package and under the name the server gives, writes its main method to find the includes of each enhancement (TRDIR: the include named after it, padded with = to 30 characters and followed by E, and every one whose name continues it — EIMP, EM001, EM002, …) and READ REPORT each, writing every line out; activates it, runs it, takes the lines from its console output, and deletes it at the end, also when a step failed. Given a class, it first finds the class's active class enhancements (ENHOBJ with ENHHEADER, tool CLASENH): over RFC, by the class's where-used list (each class enhancement it names whose E include RPY_PROGRAM_READ finds and whose EIMP makes it a friend of the class); else by SQL where the SQL read is served; else inside the helper class. The worked example of the helper-class workaround. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RCE_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there. Over RFC the module's exception NOT_FOUND ends the EMnnn includes; any other failure of the module is an error. An enhancement given by name with no include is an error.",
 *   "properties": {
 *     "enhancement": {"type": "string", "description": "With enhancement: the class enhancement's name (an enhancement implementation of a class); all its includes are read."},
 *     "class": {"type": "string", "description": "With class: the enhanced class; each of its active class enhancements is found and all its includes read."}
 *   },
 *   "anyOf": [{"required": ["enhancement"]}, {"required": ["class"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { class?, found_by?, enhancements, absent?, includes: [{ enhancement, include, lines } or { enhancement, include, missing }], routes, class_name?, deleted?, delete_failed?, incomplete? }: with class, the class and how its enhancements were found (sql, where-used or class); enhancements the class enhancements read, in name order; absent those with no include; each include in name order (E, EIMP, EM001, …) with its lines as READ REPORT or RPY_PROGRAM_READ read them, or why it was missing; routes are those taken, in their order: adt (the class's where-used list), sql (the enhancements or the includes listed), rfc (RPY_PROGRAM_READ) or temporary-class (the helper class) the code; class_name the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is; no class_name (absent when SQL found no class enhancement and no class was created). It is stored unit by unit, each include a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with HandlerResource read; counts gives the number of includes, stored the units stored, refused each unit the store refused with its words; the other facts of the result are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "class": {"type": "string"},
 *     "found_by": {"enum": ["sql", "where-used", "class"]},
 *     "enhancements": {"type": "array"},
 *     "absent": {"type": "array"},
 *     "note": {"type": "string"},
 *     "routes": {"type": "array", "items": {"enum": ["adt", "sql", "rfc", "temporary-class"]}},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["routes", "stored_in", "resources", "next", "counts", "stored", "enhancements"]
 * }
 * @purpose Reads the code of class enhancements, every include of each, by enhancement or by the class they enhance.
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @calls [HandlerGetData]
 * @calls HandlerSearch where_used
 * @calls HandlerResource write
 * @rfc [RPY_PROGRAM_READ]
 * @route rfc: rfc RPY_PROGRAM_READ
 * @route adt+rfc: tool HandlerSearch, rfc RPY_PROGRAM_READ; when the enhancements of a class
 * @route temporary-class: temporary-class
 * @route sql+temporary-class: tool HandlerGetData, temporary-class; when the enhancements of a class
 * @kind onprem
 * @tables ENHOBJ, ENHHEADER, TRDIR
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-class-enhancement';

/** What read the includes, as each unit says: READ REPORT in the helper class, or the RFC module. */
let reader = 'READ REPORT';

/** The units the result is stored in: each include. */
const UNITS = {
  includes: {
    list: true,
    unit: (include) => include.include,
    holds: (include) =>
      include.missing === undefined
        ? `the ${include.lines.length} lines of include ${include.include} of class enhancement ${include.enhancement}, as ${reader} read them`
        : `why include ${include.include} of class enhancement ${include.enhancement} was not read`,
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

/** Whether `text` holds only upper-case letters, digits, `_` and `/`, and is not empty or longer than 30. */
function plainName(text) {
  if (text === '' || text.length > 30) return false;
  for (const character of text) {
    const letter = character >= 'A' && character <= 'Z';
    const digit = character >= '0' && character <= '9';
    if (!letter && !digit && character !== '_' && character !== '/') return false;
  }
  return true;
}

const given = args.enhancement === undefined ? undefined : String(args.enhancement).toUpperCase();
const enhanced = args.class === undefined ? undefined : String(args.class).toUpperCase();
if (given === undefined && enhanced === undefined) throw new Error('give enhancement or class');
if (given !== undefined && enhanced !== undefined) throw new Error('give enhancement or class, not both');
if (given !== undefined && !plainName(given)) {
  throw new Error('enhancement must be the name of an enhancement implementation: letters, digits, _ and /');
}
if (enhanced !== undefined && !plainName(enhanced)) {
  throw new Error('class must be the name of a class: letters, digits, _ and /');
}
/**
 * Where and under which name a temporary helper class may be created: the
 * server's rule (`--allow-workaround`), as `mcp.temporaryObjects`
 * tells it. Without the permission no class is created.
 */
const temporary = mcp.temporaryObjects;

/** The way through a temporary helper class, as a lacking read names it. */
const HELPER_WAY = 'a temporary helper class (start the server with --allow-workaround)';

/** Whether `module` can be called here: an RFC destination whose allow list holds it. */
const callable = (module) => mcp.rfc.connected && mcp.rfc.modules.includes(module);

/** The error of a read with no way here: what it needs, and each way it could take. */
function lacking(need, ways) {
  return new Error(`${need}: this read needs ${ways.join(', or ')}; none is there, so nothing was read and nothing was created`);
}

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** A tool's answer: its structured data, else its text as JSON (or the text). Throws on an error. */
async function call(tool, input) {
  const answer = await mcp.call(tool, input);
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

/** The routes this run took, each once, in the order taken. */
const routes = [];
function took(route) {
  if (!routes.includes(route)) routes.push(route);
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
async function sqlRows(sql, expected, what) {
  let rows = Math.min(Math.max(1, expected), MOST_ROWS);
  let highest;
  let best;
  for (;;) {
    const answer = await mcp.call('HandlerGetData', { sql_query: sql, max_rows: rows, detail: 'medium' });
    const table = tableOf(answer);
    if (table.refused !== undefined && best === undefined) return { refused: `${what}: the read was refused: ${table.refused}` };
    took('sql');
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

/** What became of the helper class, as the answer says it: deleted, or left with the words of the deletion that failed. */
function deletion(failure) {
  return failure === undefined ? { deleted: true } : { deleted: false, delete_failed: String(failure?.message ?? failure) };
}

/** `text` as a literal of ABAP and of its SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** The class's active class enhancements (ENHOBJ with ENHHEADER, tool CLASENH), as ABAP SQL. */
const ENHANCEMENTS_OF = [
  'SELECT DISTINCT o~enhname FROM enhobj AS o',
  'INNER JOIN enhheader AS h ON h~enhname = o~enhname AND h~version = o~version',
  `WHERE o~obj_type = 'CLAS' AND o~obj_name = ${literal(enhanced ?? '')} AND o~version = 'A'`,
  "AND h~enhtooltype = 'CLASENH'",
  'ORDER BY o~enhname',
];

/** With class: its class enhancements by SQL, or undefined where the server reads no SQL. */
async function enhancementsBySql() {
  if (enhanced === undefined) return undefined;
  const rows = await sqlRows(ENHANCEMENTS_OF.join(' '), 10, "the class's enhancements (ENHOBJ)");
  if (rows.refused !== undefined) return undefined;
  const names = rows.rows.map((row) => cell(row, 'ENHNAME')).filter((name) => name !== '');
  return { names, short: rows.incomplete === undefined ? {} : { incomplete: [rows.incomplete] } };
}

// A name that says what it is, unlikely to meet another's: 8 hex digits.
let suffix = '';
for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
const className = `${temporary.prefix}RCE_${suffix}`;
const lower = className.toLowerCase();

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RCE:';

/**
 * The helper class: for each enhancement (the ones given, else the class's
 * found by its own SELECT) the includes TRDIR holds under the enhancement's
 * E include name and every name continuing it, each READ REPORT. The marks:
 * H an enhancement, I an include, L a line, MISSING an include READ REPORT
 * did not find, END the end. LIKE reads `_` as any character, so a name
 * whose first 31 characters are not the E include's is skipped.
 */
function classSource(names) {
  const lookup =
    names === undefined
      ? [`    SELECT DISTINCT o~enhname FROM enhobj AS o`, '      INNER JOIN enhheader AS h ON h~enhname = o~enhname AND h~version = o~version', `      WHERE o~obj_type = 'CLAS' AND o~obj_name = ${literal(enhanced)} AND o~version = 'A'`, "        AND h~enhtooltype = 'CLASENH'", '      ORDER BY o~enhname INTO TABLE @enhancements.']
      : names.map((name) => `    APPEND ${literal(name)} TO enhancements.`);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    '    DATA enhancements TYPE STANDARD TABLE OF enhname WITH EMPTY KEY.',
    '    DATA enhancement TYPE enhname.',
    '    DATA prefix TYPE c LENGTH 30.',
    '    DATA head TYPE c LENGTH 31.',
    '    DATA pattern TYPE c LENGTH 40.',
    '    DATA names TYPE STANDARD TABLE OF progname WITH EMPTY KEY.',
    '    DATA name TYPE progname.',
    '    DATA lines TYPE STANDARD TABLE OF string WITH EMPTY KEY.',
    '    DATA line TYPE string.',
    ...lookup,
    '    LOOP AT enhancements INTO enhancement.',
    `      out->write( |${MARK}H{ enhancement }| ).`,
    '      prefix = enhancement.',
    "      TRANSLATE prefix USING ' ='.",
    '      head = |{ prefix }E|.',
    '      pattern = |{ head }%|.',
    '      CLEAR names.',
    '      SELECT name FROM trdir WHERE name LIKE @pattern ORDER BY name INTO TABLE @names.',
    '      LOOP AT names INTO name.',
    '        IF name(31) <> head.',
    '          CONTINUE.',
    '        ENDIF.',
    `        out->write( |${MARK}I{ name }| ).`,
    '        READ REPORT name INTO lines.',
    '        IF sy-subrc <> 0.',
    `          out->write( |${MARK}MISSING { sy-subrc }| ).`,
    '          CONTINUE.',
    '        ENDIF.',
    '        LOOP AT lines INTO line.',
    `          out->write( |${MARK}L{ line }| ).`,
    '        ENDLOOP.',
    '      ENDLOOP.',
    '    ENDLOOP.',
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** The enhancements and includes the class wrote; an output without its END mark is an error. */
function readOutput(output) {
  const enhancements = [];
  const includes = [];
  let enhancement;
  let include;
  let ended = false;
  for (const raw of String(output).split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.trimEnd() === 'END') {
      ended = true;
    } else if (rest.startsWith('MISSING')) {
      if (include !== undefined) {
        include.missing = `READ REPORT found no such include (sy-subrc ${rest.slice(7).trim()})`;
        delete include.lines;
      }
    } else if (rest.startsWith('H')) {
      enhancement = rest.slice(1).trimEnd();
      enhancements.push(enhancement);
      include = undefined;
    } else if (rest.startsWith('I')) {
      include = { enhancement, include: rest.slice(1).trimEnd(), lines: [] };
      includes.push(include);
    } else if (rest.startsWith('L') && include?.lines !== undefined) {
      include.lines.push(rest.slice(1));
    }
  }
  if (!ended) throw new Error('the helper class stopped before it wrote all includes (no END mark in its output)');
  return { enhancements, includes };
}

// ---- the includes over RFC ---------------------------------------------------

/** The module that reads an include over RFC where allowed: its source lines, no class. */
const READER = 'RPY_PROGRAM_READ';

/** The tool that lists the class's users: its where-used list. */
const WHERE_USED = 'HandlerSearch';
const WHERE_USED_ACTION = { action: 'where_used' };

/**
 * The source lines of `include` read with the module, or undefined where
 * it answers that there is no such include (its exception NOT_FOUND); any
 * other failure is an error.
 */
async function sourceByRfc(include) {
  try {
    took('rfc');
    const outputs = await mcp.rfcCall(READER, { PROGRAM_NAME: include, ONLY_SOURCE: 'X', WITH_LOWERCASE: 'X', WITH_INCLUDELIST: '' });
    return (outputs.SOURCE_EXTENDED ?? []).map((line) => String(line.LINE ?? '').trimEnd());
  } catch (error) {
    if (error?.key === 'NOT_FOUND') return undefined;
    throw new Error(`${include}: ${READER} failed: ${error?.message ?? error}`);
  }
}

/**
 * The includes of each enhancement in `names`, read with the module: those
 * TRDIR holds under the E include's name (by the SQL read where it is
 * served; a name LIKE matched beyond it is skipped), each read, one the
 * module does not find missing; else E and EIMP where found, then EM001,
 * EM002, … until one is not found.
 */
async function includesByRfc(names) {
  const includes = [];
  const incomplete = [];
  for (const name of names) {
    const head = `${name.padEnd(30, '=')}E`;
    const listed = await sqlRows(`SELECT name FROM trdir WHERE name LIKE ${literal(`${head}%`)} ORDER BY name`, 20, `the includes of ${name} (TRDIR)`);
    if (listed.refused === undefined) {
      if (listed.incomplete !== undefined) incomplete.push(listed.incomplete);
      const own = listed.rows.map((row) => cell(row, 'NAME')).filter((include) => include.slice(0, 31) === head);
      for (const include of own) {
        const lines = await sourceByRfc(include);
        includes.push(lines === undefined ? { enhancement: name, include, missing: `${READER} found no such include (NOT_FOUND)` } : { enhancement: name, include, lines });
      }
      continue;
    }
    for (const include of [head, `${head}IMP`]) {
      const lines = await sourceByRfc(include);
      if (lines !== undefined) includes.push({ enhancement: name, include, lines });
    }
    // The method includes are numbered with three digits: EM001 to EM999.
    for (let method = 1; method <= 999; method += 1) {
      const include = `${head}M${String(method).padStart(3, '0')}`;
      const lines = await sourceByRfc(include);
      if (lines === undefined) break;
      includes.push({ enhancement: name, include, lines });
    }
  }
  return { includes, incomplete };
}

// ---- the class enhancements by where-used ------------------------------------

/** The ADT type of a class enhancement in a where-used list. */
const CLASS_ENHANCEMENT = 'ENHO/XH';

/**
 * With class, over RFC: the class enhancements the class's where-used
 * list names (each user of type ENHO/XH, once, in name order), and a line
 * where SAP counts more usages than its list holds. A list that is not read
 * is an error.
 */
async function enhancementsByWhereUsed() {
  const answer = await call(WHERE_USED, { ...WHERE_USED_ACTION, objects: [{ object_type: 'CLAS/OC', object_name: enhanced }], detail: 'full' });
  const query = answer.queries?.[0];
  const errors = query?.errors ?? [];
  if (query === undefined || errors.length > 0) {
    const words = errors.map((error) => error.message).join('; ');
    throw new Error(`${enhanced}: the where-used list of the class was not read: ${words === '' ? 'no list in the answer' : words}`);
  }
  took('adt');
  const users = (query.items ?? []).filter((item) => item.role === 'result' && item.object_type === CLASS_ENHANCEMENT);
  const names = [...new Set(users.map((item) => String(item.object_name ?? '').toUpperCase()).filter((name) => name !== ''))].sort();
  const counted = query.totals?.references_sap ?? 0;
  const returned = query.totals?.references_returned ?? 0;
  return { names, incomplete: counted > returned ? [`the where-used list of ${enhanced}: SAP counts ${counted} usages, its list holds ${returned}`] : [] };
}

/** `line` in lower case, its words split by single blanks. */
function words(line) {
  return line
    .toLowerCase()
    .split(' ')
    .filter((part) => part !== '')
    .join(' ');
}

/**
 * Whether the includes read of `name` make it a class enhancement of the
 * class: its E include is there, and its EIMP makes its local class a
 * friend of the class (`CLASS <class> DEFINITION LOCAL FRIENDS …`), as SAP
 * writes it for a class enhancement.
 */
function enhancesTheClass(name, includes) {
  const head = `${name.padEnd(30, '=')}E`;
  const own = includes.filter((include) => include.enhancement === name && include.lines !== undefined);
  const friends = `class ${enhanced.toLowerCase()} definition local friends `;
  return own.some((include) => include.include === head) && own.some((include) => include.include === `${head}IMP` && include.lines.some((line) => words(line).startsWith(friends)));
}

// The routes in the library's order (ADT, tables, RFC, the class): with
// class, its where-used list first where the module can check its users
// over RFC; the SQL read (ENHOBJ) only for the class route, whose class
// then reads only the enhancements it names.
const byWhereUsed = enhanced !== undefined && callable(READER);
const found = byWhereUsed ? undefined : await enhancementsBySql();
if (found !== undefined && found.names.length === 0) {
  // SQL served no class enhancement: nothing to read, no class created.
  const none = found.short.incomplete === undefined ? { note: 'the class has no active class enhancement' } : found.short;
  return stored({ class: enhanced, found_by: 'sql', enhancements: [], includes: [], routes, ...none });
}
let names = given !== undefined ? [given] : found?.names;
let foundBy = 'sql';
const listShort = [];
if (byWhereUsed) {
  const listed = await enhancementsByWhereUsed();
  names = listed.names;
  foundBy = 'where-used';
  listShort.push(...listed.incomplete);
}

if (names !== undefined && callable(READER)) {
  reader = READER;
  const read = await includesByRfc(names);
  if (given !== undefined && read.includes.length === 0) throw new Error(`${given}: no include of this class enhancement found (${READER} found no ${given.padEnd(30, '=')}E)`);
  // A user the where-used list names is one of the class's enhancements only where its includes say so.
  const kept = foundBy === 'where-used' ? names.filter((name) => enhancesTheClass(name, read.includes)) : names;
  const includes = read.includes.filter((include) => kept.includes(include.enhancement));
  const notFound = kept.filter((name) => !includes.some((include) => include.enhancement === name));
  const incomplete = [...(found?.short.incomplete ?? []), ...listShort, ...read.incomplete];
  return stored({
    ...(enhanced === undefined ? {} : { class: enhanced, found_by: foundBy }),
    enhancements: kept,
    ...(notFound.length > 0 ? { absent: notFound } : {}),
    ...(enhanced !== undefined && kept.length === 0 ? { note: 'the class has no active class enhancement' } : {}),
    includes,
    routes,
    ...(incomplete.length === 0 ? {} : { incomplete }),
  });
}

if (!temporary.allowed) {
  const rfcWay = `${READER} over RFC (an RFC destination whose allow list holds it)`;
  throw lacking('the code of a class enhancement (its includes)', [rfcWay, HELPER_WAY]);
}
let created = false;
let failure;
let read;
let lockHandle;
try {
  await call('HandlerWrite', {
    action: 'create',
    object_type: 'CLASS',
    object_name: className,
    package_name: temporary.package,
    description: 'Temporary: reads class enhancements',
  });
  created = true;
  const locked = await call('HandlerWrite', { action: 'lock', object_type: 'CLASS', object_name: className });
  lockHandle = locked.lock_handle;
  await call('HandlerWrite', {
    action: 'update',
    object_type: 'CLASS',
    object_name: className,
    source_code: classSource(names),
    lock_handle: lockHandle,
  });
  await call('HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: lockHandle });
  lockHandle = undefined;
  await call('HandlerWrite', { action: 'activate', object_type: 'CLASS', object_name: className });
  took('temporary-class');
  const ran = await call('HandlerRun', { action: 'run', object_type: 'CLASS', object_name: className });
  read = readOutput(ran.output ?? '');
  if (given !== undefined && read.includes.length === 0) {
    throw new Error(`${given}: no include of this class enhancement found (TRDIR has no ${given.padEnd(30, '=')}E)`);
  }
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
const notFound = read.enhancements.filter((name) => !read.includes.some((include) => include.enhancement === name));
return stored({
  ...(enhanced === undefined ? {} : { class: enhanced, found_by: found === undefined ? 'class' : 'sql', ...found?.short }),
  enhancements: read.enhancements,
  ...(notFound.length > 0 ? { absent: notFound } : {}),
  ...(enhanced !== undefined && read.enhancements.length === 0 ? { note: 'the class has no active class enhancement' } : {}),
  includes: read.includes,
  routes,
  class_name: className,
  ...deletion(deleteFailure),
});

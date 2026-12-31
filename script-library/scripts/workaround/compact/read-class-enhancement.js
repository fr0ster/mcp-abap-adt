/**
 * @script read-class-enhancement
 * @description Reads the code of class enhancements — every include of each: E, EIMP and
 * each EMnnn — by enhancement or by the class they enhance; returns
 * { summary, data }, the includes the data.
 * @input {
 *   "type": "object",
 *   "description": "Reads the code of class enhancements: of each, its E and EIMP includes and every method include (EMnnn) they name in an INCLUDE statement. ADT refuses these includes by name for their length but serves their version history, and the active source is read from it, no class created; given a class, its class enhancements are those its where-used list names whose includes say they enhance it; where the includes name no class, ENHOBJ decides by the SQL read, and where that is not served the enhancement is read and named as open. Where ADT does not give them, the includes are read with RPY_PROGRAM_READ where the run's RFC destination allows it, the same way; else through a temporary helper class, only where the server allows temporary objects (--allow-workaround; else it says so and creates nothing): created in the package and under the name the server gives, it finds the includes in TRDIR and, given a class, the class's active class enhancements (ENHOBJ with ENHHEADER, tool CLASENH; by the SQL read where that is served) and reads each with READ REPORT; it is deleted at the end, also when a step failed. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RCE_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there. An enhancement given by name with no include is an error.",
 *   "properties": {
 *     "enhancement": {"type": "string", "description": "With enhancement: the class enhancement's name (an enhancement implementation of a class); all its includes are read."},
 *     "class": {"type": "string", "description": "With class: the enhanced class; each of its active class enhancements is found and all its includes read."}
 *   },
 *   "anyOf": [{"required": ["enhancement"]}, {"required": ["class"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "JSON { summary: { unread?, incomplete?, absent?, class?, found_by?, enhancements, routes, class_name?, deleted?, delete_failed?, includes }, data: [{ enhancement, include, lines } or { enhancement, include, missing }] }: with class, the class and how its enhancements were found (sql, where-used or class); enhancements the class enhancements read, in name order; absent those with no include; each include in name order (E, EIMP, EM001, …) with its lines, or why it was missing; routes are those taken, in their order: adt (the class's where-used list, the includes), sql (the enhancements listed), rfc (RPY_PROGRAM_READ) or temporary-class (the helper class) the code; class_name the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is; no class_name (absent when SQL found no class enhancement and no class was created). includes in the summary is the number of entries in data; unread names, first, each entry that was not read or not whole, with why.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "class": {"type": "string"},
 *         "found_by": {"enum": ["sql", "where-used", "class"]},
 *         "enhancements": {"type": "array"},
 *         "absent": {"type": "array"},
 *         "note": {"type": "string"},
 *         "routes": {"type": "array", "items": {"enum": ["adt", "sql", "rfc", "temporary-class"]}},
 *         "class_name": {"type": "string"},
 *         "deleted": {"type": "boolean"},
 *         "delete_failed": {"type": "string"},
 *         "incomplete": {"type": "array"},
 *         "includes": {"type": "integer"}
 *       },
 *       "required": ["routes", "enhancements", "includes"]
 *     },
 *     "data": {"type": "array"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads the code of class enhancements, every include of each, by enhancement or by the class they enhance.
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @calls [HandlerGetData]
 * @calls [HandlerRead]
 * @calls HandlerSearch where_used
 * @rfc [RPY_PROGRAM_READ]
 * @route adt: tool HandlerRead, tool HandlerSearch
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

/**
 * The answer (the library README, "What a script answers"): `data`, each include with its lines;
 * and `summary`: what was not read first —
 * `unread` names each entry not read, and what stays open, with why —,
 * then the run's facts and the number of includes. The run places it by its size.
 */
function answerOf({ includes: data, incomplete, absent, open = [], ...facts }) {
  const unread = [...open, ...data.flatMap((include) => {
    const why = include.missing ?? include.incomplete ?? include.unread;
    return why === undefined ? [] : [{ what: include.include, why }];
  })];
  return {
    summary: {
      ...(unread.length === 0 ? {} : { unread }),
      ...(incomplete === undefined ? {} : { incomplete }),
      ...(absent === undefined ? {} : { absent }),
      ...facts,
      includes: data.length,
    },
    data,
  };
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

// ---- the includes over ADT, or over RFC ----------------------------------------

/**
 * The ADT reads of an include. ADT refuses a source read by a name over 30
 * characters, as every class enhancement's include has, but serves the
 * include's version history, whose version 0 is the active source.
 */
const ADT = {
  versions: (include) => ['HandlerRead', { object_type: 'INCLUDE', object_name: include, part: 'versions', detail: 'full' }],
  content: (include, id) => ['HandlerRead', { object_type: 'INCLUDE', object_name: include, part: 'version_source', version_id: id, detail: 'terse' }],
};

/** The code of the version history's answer for an include that is not on the system. */
const ABSENT = 'ADT_OBJECT_NOT_FOUND';

/** The source lines of `include` over ADT, or undefined where it is not on the system or not active; any other failure is an error. */
async function sourceByAdt(include) {
  const [tool, input] = ADT.versions(include);
  const answer = await mcp.call(tool, input);
  const text = textOf(answer);
  if (answer.isError) {
    if (text.startsWith('{') && JSON.parse(text).code === ABSENT) return undefined;
    throw new Error(`${include}: ${tool}: ${text}`);
  }
  const listed = text.startsWith('{') ? JSON.parse(text).versions : undefined;
  if (!Array.isArray(listed)) throw new Error(`${include}: ${tool} listed no versions`);
  const active = listed.find((version) => Number(version.versionId) === 0);
  if (active === undefined) return undefined;
  const content = await call(...ADT.content(include, active.versionId));
  if (typeof content.source !== 'string') throw new Error(`${include}: ${tool} gave no source of the active version`);
  took('adt');
  return content.source.split('\n').map((line) => line.trimEnd());
}

/** The module that reads an include over RFC where allowed: its source lines, no class. */
const READER = 'RPY_PROGRAM_READ';

/** The source lines of `include` read with the module, or undefined where it answers that there is no such include (its exception NOT_FOUND); any other failure is an error. */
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

/** The includes `lines` name in an INCLUDE statement, upper case. */
function includedBy(lines) {
  const names = [];
  for (const line of lines) {
    const [statement, name] = line.trim().toUpperCase().split('.')[0].split(' ').filter((part) => part !== '');
    if (statement === 'INCLUDE' && name !== undefined) names.push(name);
  }
  return names;
}

/**
 * The includes of each enhancement in `names`, each read with `sourceOf`, in
 * name order: its E and EIMP where found, and every one an INCLUDE statement
 * of those names — the method includes, whose numbers may have gaps
 * (measured on premise 2026-12-31: 7 of 50 enhancements; the statements
 * named the includes TRDIR holds for all 50). One named but not found is
 * missing.
 */
async function includesBy(sourceOf, names) {
  const includes = [];
  for (const name of names) {
    const head = `${name.padEnd(30, '=')}E`;
    const own = [];
    const asked = [head, `${head}IMP`];
    const named = new Set();
    for (const include of asked) {
      const lines = await sourceOf(include);
      if (lines === undefined) {
        own.push({ enhancement: name, include, missing: 'named by an INCLUDE statement, but there is no such active include' });
        continue;
      }
      own.push({ enhancement: name, include, lines });
      for (const each of includedBy(lines)) {
        if (!each.startsWith(head)) continue;
        named.add(each);
        if (!asked.includes(each)) asked.push(each);
      }
    }
    includes.push(...own.filter((each) => each.lines !== undefined || named.has(each.include)).sort((first, second) => (first.include < second.include ? -1 : 1)));
  }
  return includes;
}

/** The tool that lists the class's users: its where-used list. */
const WHERE_USED = 'HandlerSearch';
const WHERE_USED_ACTION = { action: 'where_used' };

// ---- the class enhancements by where-used ------------------------------------

/** The ADT type of a class enhancement in a where-used list. */
const CLASS_ENHANCEMENT = 'ENHO/XH';

/**
 * With class: the class enhancements the class's where-used
 * list names (each user of type ENHO/XH, once, in name order), and a line
 * where SAP counts more usages than its list holds. A list that is not read
 * is an error. Asked once: a later route takes the list already read.
 */
let usedBy;
async function enhancementsByWhereUsed() {
  if (usedBy !== undefined) {
    took('adt');
    return usedBy;
  }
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
  usedBy = { names, incomplete: counted > returned ? [`the where-used list of ${enhanced}: SAP counts ${counted} usages, its list holds ${returned}`] : [] };
  return usedBy;
}

/**
 * The class the includes read of `name` say it enhances, or undefined where
 * they name none, as an enhancement that only adds methods: the type of
 * CORE_OBJECT in the local class SAP writes for its pre-, post- and
 * overwrite methods, or the class that local class is made a friend of.
 */
function enhancedClass(name, includes) {
  for (const include of includes) {
    if (include.enhancement !== name) continue;
    for (const line of include.lines ?? []) {
      const words = line.toUpperCase().split('.')[0].split(' ').filter((part) => part !== '');
      const core = words.indexOf('CORE_OBJECT');
      if (core !== -1 && words.slice(core + 1, core + 4).join(' ') === 'TYPE REF TO' && words[core + 4] !== undefined) return words[core + 4];
      if (words[0] === 'CLASS' && words.slice(2, 5).join(' ') === 'DEFINITION LOCAL FRIENDS') return words[1];
    }
  }
  return undefined;
}

/**
 * The answer read with `sourceOf`, no class created: the includes of the
 * enhancement given, or of the class's: those its where-used list names —
 * every class enhancement that enhances the class or only uses it — and
 * whose includes say they enhance it. Where they name no class, ENHOBJ
 * decides by the SQL read; where that is not served, it is kept and named as
 * open. Undefined where the enhancement given has no include.
 */
async function withoutClass(sourceOf) {
  if (given !== undefined) {
    const includes = await includesBy(sourceOf, [given]);
    return includes.length === 0 ? undefined : answerOf({ enhancements: [given], includes, routes });
  }
  const listed = await enhancementsByWhereUsed();
  const read = await includesBy(sourceOf, listed.names);
  const said = new Map(listed.names.map((name) => [name, enhancedClass(name, read)]));
  const silent = listed.names.filter((name) => said.get(name) === undefined);
  const table = silent.length === 0 ? undefined : await enhancementsBySql();
  const whole = table !== undefined && table.short.incomplete === undefined;
  const kept = listed.names.filter((name) => (said.get(name) === undefined ? !whole || table.names.includes(name) : said.get(name) === enhanced));
  const open = whole ? [] : silent.filter((name) => !(table?.names ?? []).includes(name));
  return answerOf({
    class: enhanced,
    found_by: 'where-used',
    enhancements: kept,
    ...(kept.length === 0 ? { note: 'the class has no active class enhancement' } : {}),
    includes: read.filter((include) => kept.includes(include.enhancement)),
    routes,
    open: open.map((name) => ({ what: `whether ${name} enhances ${enhanced} or only uses it`, why: 'its includes name no class, and the SQL read of ENHOBJ, which tells it, did not', how: 'start the server with --enable-data-tools' })),
    ...(listed.incomplete.length === 0 ? {} : { incomplete: listed.incomplete }),
  });
}

// The routes in the library's order: ADT, the module over RFC, the class.
// A later one is taken only where the one before could not read.
let adtFailed;
let direct;
try {
  direct = { read: await withoutClass(sourceByAdt) };
} catch (error) {
  adtFailed = String(error?.message ?? error);
  routes.length = 0;
}
if (direct === undefined && callable(READER)) direct = { read: await withoutClass(sourceByRfc) };
if (direct !== undefined) {
  if (direct.read === undefined) throw new Error(`${given}: no include of this class enhancement found (there is no active ${given.padEnd(30, '=')}E)`);
  return direct.read;
}

if (!temporary.allowed) {
  const rfcWay = `${READER} over RFC (an RFC destination whose allow list holds it)`;
  throw new Error(`${lacking('the code of a class enhancement (its includes)', [rfcWay, HELPER_WAY]).message}; ADT did not give it: ${adtFailed}`);
}
// Only for the class: its enhancements by the SQL read where it is served, else found inside it.
const found = await enhancementsBySql();
if (found !== undefined && found.names.length === 0) {
  // SQL served no class enhancement: nothing to read, no class created.
  const none = found.short.incomplete === undefined ? { note: 'the class has no active class enhancement' } : found.short;
  return answerOf({ class: enhanced, found_by: 'sql', enhancements: [], includes: [], routes, ...none });
}
const names = given !== undefined ? [given] : found?.names;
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
return answerOf({
  ...(enhanced === undefined ? {} : { class: enhanced, found_by: found === undefined ? 'class' : 'sql', ...found?.short }),
  enhancements: read.enhancements,
  ...(notFound.length > 0 ? { absent: notFound } : {}),
  ...(enhanced !== undefined && read.enhancements.length === 0 ? { note: 'the class has no active class enhancement' } : {}),
  includes: read.includes,
  routes,
  class_name: className,
  ...deletion(deleteFailure),
});

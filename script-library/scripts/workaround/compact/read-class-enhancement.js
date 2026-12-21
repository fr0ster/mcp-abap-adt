/**
 * @script read-class-enhancement
 * @description Reads the code of class enhancements, which ADT does not serve — every
 * include of each: E, EIMP and each EMnnn — by enhancement or by the class
 * they enhance; stores each include in a session resource, returns the index.
 * @input {
 *   "type": "object",
 *   "description": "Reads the code of class enhancements — which ADT does not serve — through a temporary helper class, only where the server allows temporary objects (--allow-temporary-objects; else it says so and creates nothing): creates it in the package and under the name the server gives, writes its main method to find the includes of each enhancement (TRDIR: the include named after it, padded with = to 30 characters and followed by E, and every one whose name continues it — EIMP, EM001, EM002, …) and READ REPORT each, writing every line out; activates it, runs it, takes the lines from its console output, and deletes it at the end, also when a step failed. Given a class, it first finds the class's active class enhancements (ENHOBJ with ENHHEADER, tool CLASENH): by SQL where the SQL read is served, else inside the helper class. The worked example of the helper-class workaround.",
 *   "properties": {
 *     "enhancement": {"type": "string", "description": "With enhancement: the class enhancement's name (an enhancement implementation of a class); all its includes are read."},
 *     "class": {"type": "string", "description": "With class: the enhanced class; each of its active class enhancements is found and all its includes read."}
 *   },
 *   "anyOf": [{"required": ["enhancement"]}, {"required": ["class"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { class?, found_by?, enhancements, absent?, includes: [{ enhancement, include, lines } or { enhancement, include, missing }], class_name?, deleted?, delete_failed?, incomplete? }: with class, the class and how its enhancements were found (sql or class); enhancements the class enhancements read, in name order; absent those with no include; each include in name order (E, EIMP, EM001, …) with its lines as READ REPORT read them, or why it was missing; class_name the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is; no class_name (absent when SQL found no class enhancement and no class was created). It is stored unit by unit, each include a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with ReadResource; counts gives the number of includes, stored the units stored, refused each unit the store refused with its words; the other facts of the result are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "class": {"type": "string"},
 *     "found_by": {"enum": ["sql", "class"]},
 *     "enhancements": {"type": "array"},
 *     "absent": {"type": "array"},
 *     "note": {"type": "string"},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored", "enhancements"]
 * }
 * @calls [HandlerCreate]
 * @calls [HandlerLock]
 * @calls [HandlerUpdate]
 * @calls [HandlerActivate]
 * @calls [HandlerProfileRun]
 * @calls [HandlerDelete]
 * @calls [HandlerGetData]
 * @calls WriteResource
 * @kind onprem
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-class-enhancement';

/** The units the result is stored in: each include. */
const UNITS = {
  includes: {
    list: true,
    unit: (include) => include.include,
    holds: (include) =>
      include.missing === undefined
        ? `the ${include.lines.length} lines of include ${include.include} of class enhancement ${include.enhancement}, as READ REPORT read them`
        : `why include ${include.include} of class enhancement ${include.enhancement} was not read`,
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
    next: parts.map((part) => ({ read: part.uri, for: `the units it lists, each with the URI of the resource holding it: ReadResource the ones you need` })),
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
  if (entries.length < 2) throw new Error(`WriteResource refused the index of ${SCRIPT}'s result: ${written.refused}`);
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
  const answer = await mcp.call('WriteResource', { kind: 'transfer', text, description, mime_type: 'application/json' }, { session: key });
  const words = answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
  if (!answer.isError) return { uri: JSON.parse(words).uri };
  const refusal = words.startsWith('{') ? JSON.parse(words) : undefined;
  if (refusal?.error === 'resource_too_large') return { refused: String(refusal.message ?? refusal.error) };
  throw new Error(`WriteResource: ${words}`);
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
 * server's rule (`--allow-temporary-objects`), as `mcp.temporaryObjects`
 * tells it. Without the permission no class is created.
 */
const temporary = mcp.temporaryObjects;

/** The way through a temporary helper class, as a lacking read names it. */
const HELPER_WAY = 'a temporary helper class (start the server with --allow-temporary-objects)';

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

const found = await enhancementsBySql();
if (found !== undefined && found.names.length === 0) {
  // SQL served no class enhancement: nothing to read, no class created.
  const none = found.short.incomplete === undefined ? { note: 'the class has no active class enhancement' } : found.short;
  return stored({ class: enhanced, found_by: 'sql', enhancements: [], includes: [], ...none });
}
const names = given !== undefined ? [given] : found?.names;

if (!temporary.allowed) throw lacking('the code of a class enhancement (READ REPORT of its includes)', [HELPER_WAY]);
let created = false;
let failure;
let read;
let lockHandle;
try {
  await call('HandlerCreate', {
    object_type: 'CLASS',
    class_name: className,
    package_name: temporary.package,
    description: 'Temporary: reads class enhancements',
  });
  created = true;
  const locked = await call('HandlerLock', { object_type: 'CLASS', action: 'lock', object_name: className });
  lockHandle = locked.lock_handle;
  await call('HandlerUpdate', {
    object_type: 'CLASS',
    class_name: className,
    source_code: classSource(names),
    lock_handle: lockHandle,
  });
  await call('HandlerLock', { object_type: 'CLASS', action: 'unlock', object_name: className, lock_handle: lockHandle });
  lockHandle = undefined;
  await call('HandlerActivate', { object_type: 'CLASS', object_name: className });
  const ran = await call('HandlerProfileRun', { target_type: 'CLASS', class_name: className });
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
    await call('HandlerLock', { object_type: 'CLASS', action: 'unlock', object_name: className, lock_handle: lockHandle });
  } catch {
    // The delete below says whether the class could go.
  }
}

// The class goes, whatever happened above.
let deleteFailure;
if (created) {
  try {
    await call('HandlerDelete', { object_type: 'CLASS', class_name: className });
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
  class_name: className,
  ...deletion(deleteFailure),
});

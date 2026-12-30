/**
 * @script read-documentation
 * @description Reads object documentation and message long texts (SE61), which ADT does
 * not serve; stores each in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads object documentation and message long texts (SE61 documents: a data element's, a function module's, a class's, a message's long text, …), which ADT does not serve: each document's newest active version, line by line in SAP's ITF. With the SQL read served it reads the document tables (DOKHL, DOKTL) and creates nothing; else it calls DOCU_GET for each document inside a temporary helper class, only where the server allows temporary objects (--allow-workaround; else it says so and creates nothing): created in the package and under the name the server gives, run and deleted at the end, also when a step failed. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RDO_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there.",
 *   "properties": {
 *     "documents": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "object": {"type": "string"}, "language": {"type": "string"}, "type": {"enum": ["E", "T"]}}, "required": ["id", "object"]}, "description": "The documents, each { id, object, language?, type? }: id the document class (DE data element, FU function module, CL class, NA message long text, …), object its name as SE61 keeps it, language a one-letter SAP language key where it differs from the top-level language, type E or T (without it: where SQL is read, the newest active version of either, E before T in the same version; in the helper class E, as DOCU_GET reads by default, so a document with a T version only is found by SQL alone)."},
 *     "messages": {"type": "array", "items": {"type": "object", "properties": {"class": {"type": "string"}, "number": {"type": ["integer", "string"]}, "language": {"type": "string"}}, "required": ["class", "number"]}, "description": "Message long texts, each { class, number, language? }: the message class and the message number, language where it differs from the top-level language; read as the document NA <class><number>."},
 *     "language": {"type": "string", "description": "The one-letter SAP language key (E, D, …) the documents and messages are read in; one that names its own language is read in that one."}
 *   },
 *   "required": ["language"],
 *   "anyOf": [{"required": ["documents"]}, {"required": ["messages"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { documents: [{ id, object, language, type, version, state?, lines, incomplete? } or { id, object, language, missing }], routes, class_name?, deleted?, delete_failed?, incomplete? }: each document as asked, in order, one asked for twice once; lines are its ITF lines, each the paragraph format (two characters) and the text; missing says why there is none (no document, or no active version and the newest one's state, or none among the rows served); incomplete says that not all of its lines may be there, or that the newest active version could not be established, and state is absent where the version's header was not read; routes is sql or temporary-class, and class_name the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. It is stored unit by unit, each document a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with HandlerResource read; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result (the route, the helper class) are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "routes": {"type": "array", "items": {"enum": ["sql", "temporary-class"]}},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["routes", "stored_in", "resources", "next", "counts", "stored"]
 * }
 * @purpose Reads object documentation and message long texts (SE61), the newest active version of each.
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @calls [HandlerGetData]
 * @calls HandlerResource write
 * @route sql: tool HandlerGetData
 * @route temporary-class: temporary-class
 * @kind onprem
 * @tables DOKHL, DOKTL
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-documentation';

/** The units the result is stored in: one document, each. */
const UNITS = {
  documents: {
    list: true,
    unit: (document) => `${document.id} ${document.object} ${document.language}`,
    holds: (document) => `document ${document.id} ${document.object}, language ${document.language}: ${document.lines === undefined ? `missing, ${oneLine(document.missing ?? 'not read')}` : `${document.lines.length} ITF lines${document.incomplete === undefined ? '' : `, incomplete: ${document.incomplete}`}`}`,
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

/** Whether `character` is an upper-case letter or a digit. */
function letterOrDigit(character) {
  return (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9');
}

/** Whether `text` can stand inside a quoted literal: no quote, no control character, not empty, at most `most`. */
function literalText(text, most) {
  if (text === '' || text.length > most) return false;
  for (const character of text) {
    if (character === "'" || character === '`' || character < ' ') return false;
  }
  return true;
}

if (args.language === undefined) {
  throw new Error('language is required: the one-letter SAP language key (E, D, …) the documents and messages are read in; a document or message may name its own');
}
languageOf(args.language, 'language');

/** A one-letter SAP language key, upper case, or an error naming `where`. */
function languageOf(value, where) {
  const text = String(value ?? '').trim().toUpperCase();
  if (text.length !== 1 || !literalText(text, 1)) {
    throw new Error(`${where}: language must be a one-letter SAP language key (E, D, …)`);
  }
  return text;
}

const asked = [];
/** Takes a document, once: one asked for twice, or as a document and as a message, is read once. */
function ask(id, object, language, type) {
  if (!asked.some((document) => document.id === id && document.object === object && document.language === language && document.type === type)) asked.push({ id, object, language, type });
}
for (const [at, each] of (args.documents ?? []).entries()) {
  const where = `documents[${at}]`;
  const id = String(each?.id ?? '').trim().toUpperCase();
  if (id.length !== 2 || ![...id].every(letterOrDigit)) throw new Error(`${where}: id must be a two-character document class (DE, FU, CL, NA, …)`);
  const object = String(each?.object ?? '').trim().toUpperCase();
  if (!literalText(object, 60)) throw new Error(`${where}: object must be the document's name, at most 60 characters, no quote`);
  const type = each?.type === undefined ? undefined : String(each.type).trim().toUpperCase();
  if (type !== undefined && type !== 'E' && type !== 'T') throw new Error(`${where}: type must be E or T`);
  ask(id, object, languageOf(each?.language ?? args.language, where), type);
}
for (const [at, each] of (args.messages ?? []).entries()) {
  const where = `messages[${at}]`;
  const messageClass = String(each?.class ?? '').trim().toUpperCase();
  if (!literalText(messageClass, 20)) throw new Error(`${where}: class must be a message class, at most 20 characters, no quote`);
  const number = String(each?.number ?? '').trim();
  if (number === '' || number.length > 3 || ![...number].every((character) => character >= '0' && character <= '9')) {
    throw new Error(`${where}: number must be a message number, 0 … 999`);
  }
  ask('NA', `${messageClass}${number.padStart(3, '0')}`, languageOf(each?.language ?? args.language, where), undefined);
}
if (asked.length === 0) throw new Error('give documents or messages, at least one');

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
const parallel = mcp.parallelCalls;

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

// ---- the helper class --------------------------------------------------------

/** A helper class name that says what it is, unlikely to meet another's: 8 hex digits. */
function helperName(kind) {
  let suffix = '';
  for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
  return `${temporary.prefix}${kind}_${suffix}`;
}

/**
 * Creates the class `className` with `source` (written under the lock it
 * takes and releases), activates and runs it, and hands its console output
 * to `read`; releases a lock still held and deletes the class at the end,
 * also when a step failed. It answers what `read` made of the output and
 * the facts of the class: its name and whether it was deleted, with the
 * words of a deletion that failed. A failed step is an error, which says
 * whether the class was deleted, and names it when it was not.
 */
async function inHelperClass(className, source, description, read) {
  if (!temporary.allowed) throw lacking(SCRIPT, [HELPER_WAY]);
  let created = false;
  let failure;
  let result;
  let lockHandle;
  try {
    await call('HandlerWrite', { action: 'create', object_type: 'CLASS', object_name: className, package_name: temporary.package, description });
    created = true;
    const locked = await call('HandlerWrite', { action: 'lock', object_type: 'CLASS', object_name: className });
    lockHandle = locked.lock_handle;
    await call('HandlerWrite', { action: 'update', object_type: 'CLASS', object_name: className, source_code: source, lock_handle: lockHandle });
    await call('HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: lockHandle });
    lockHandle = undefined;
    await call('HandlerWrite', { action: 'activate', object_type: 'CLASS', object_name: className });
    const ran = await call('HandlerRun', { action: 'run', object_type: 'CLASS', object_name: className });
    result = read(String(ran.output ?? ''));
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
  return { result, helper: { class_name: className, ...deletion(deleteFailure) } };
}

/** What became of the helper class, as the answer says it: deleted, or left with the words of the deletion that failed. */
function deletion(failure) {
  return failure === undefined ? { deleted: true } : { deleted: false, delete_failed: String(failure?.message ?? failure) };
}

// ---- the documents -----------------------------------------------------------

/** A document's states that count as active, as DOCU_GET counts them. */
const ACTIVE = ['A', 'O'];

/** An ITF line as answered: the paragraph format in two characters, a blank, the text. */
function itfLine(format, text) {
  return `${String(format ?? '').padEnd(2)} ${String(text ?? '')}`.trimEnd();
}

/** `text` as a literal of ABAP and of its SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** The SQL condition naming one asked document. */
function conditionOf(document, prefix) {
  const type = document.type === undefined ? '' : ` AND ${prefix}typ = ${literal(document.type)}`;
  return `( ${prefix}id = ${literal(document.id)} AND ${prefix}object = ${literal(document.object)} AND ${prefix}langu = ${literal(document.language)}${type} )`;
}

/** Whether an SQL row is one of `document`'s. */
function rowOf(document, row) {
  return (
    cell(row, 'ID') === document.id &&
    cell(row, 'OBJECT') === document.object &&
    cell(row, 'LANGU') === document.language &&
    (document.type === undefined || cell(row, 'TYP') === document.type)
  );
}

/** The documents by SQL: undefined where the server reads no SQL, or refused the headers and no line came. A refused read of the headers loses no line that came: it is a short one, its words said. */
async function bySql() {
  const headers = asked.map((document) => conditionOf(document, '')).join(' OR ');
  const lines = asked.map((document) => conditionOf(document, 'h~')).join(' OR ');
  const [found, texts] = await Promise.all([
    sqlRows(`SELECT id, object, langu, typ, dokversion, dokstate FROM dokhl WHERE ${headers}`, asked.length, 0, 'the documents (DOKHL)'),
    sqlRows(
      `SELECT h~id, h~object, h~langu, h~typ, h~dokversion, l~line, l~dokformat, l~doktext FROM dokhl AS h INNER JOIN doktl AS l ON l~id = h~id AND l~object = h~object AND l~langu = h~langu AND l~typ = h~typ AND l~dokversion = h~dokversion WHERE ( ${lines} ) AND h~dokstate IN ( 'A', 'O' )`,
      asked.length * 20,
      1 % parallel,
      'the text lines (DOKTL)',
    ),
  ]);
  if (texts.refused !== undefined || (found.refused !== undefined && texts.rows.length === 0)) return undefined;
  const versions = found.refused === undefined ? found : { rows: [], incomplete: found.refused };
  const incomplete = [versions.incomplete, texts.incomplete].filter((each) => each !== undefined);
  const documents = asked.map((document) => {
    const mine = versions.rows.filter((row) => rowOf(document, row));
    const base = { id: document.id, object: document.object, language: document.language };
    // The text lines come with an active version of their own: one whose
    // header was not read counts beside the active headers read.
    const read = mine.filter((row) => ACTIVE.includes(cell(row, 'DOKSTATE')));
    const same = (first, second) => cell(first, 'TYP') === cell(second, 'TYP') && cell(first, 'DOKVERSION') === cell(second, 'DOKVERSION');
    const unheaded = texts.rows.filter((row) => rowOf(document, row) && !read.some((header) => same(header, row)));
    const active = [...read, ...unheaded];
    if (mine.length === 0 && active.length === 0) return { ...base, missing: versions.incomplete === undefined ? 'no such document' : `not found, but ${versions.incomplete}` };
    if (active.length === 0) {
      const newest = mine.reduce((best, row) => (Number(cell(row, 'DOKVERSION')) > Number(cell(best, 'DOKVERSION')) ? row : best));
      return { ...base, missing: `no active version${versions.incomplete === undefined ? '' : ' among those read'}: the newest, ${Number(cell(newest, 'DOKVERSION'))}, has the state ${cell(newest, 'DOKSTATE') || 'blank'}${versions.incomplete === undefined ? '' : `; ${versions.incomplete}`}` };
    }
    // The newest active version; of two types, E first, as DOCU_GET reads it by default.
    const chosen = active.reduce((best, row) => {
      const version = Number(cell(row, 'DOKVERSION'));
      const bestVersion = Number(cell(best, 'DOKVERSION'));
      if (version !== bestVersion) return version > bestVersion ? row : best;
      return cell(row, 'TYP') === 'E' ? row : best;
    });
    const version = cell(chosen, 'DOKVERSION');
    const type = cell(chosen, 'TYP');
    const lines = texts.rows
      .filter((row) => rowOf(document, row) && cell(row, 'TYP') === type && cell(row, 'DOKVERSION') === version)
      .map((row) => ({ line: Number(cell(row, 'LINE')), text: itfLine(row?.DOKFORMAT ?? row?.dokformat, row?.DOKTEXT ?? row?.doktext) }))
      .sort((first, second) => first.line - second.line)
      .map((row) => row.text);
    const headed = read.includes(chosen);
    const unread = [...(headed && versions.incomplete === undefined ? [] : ['the newest active version could not be established']), ...incomplete];
    return { ...base, type, version: Number(version), ...(headed ? { state: cell(chosen, 'DOKSTATE') } : {}), lines, ...(unread.length === 0 ? {} : { incomplete: unread.join('; ') }) };
  });
  return { documents, routes: ['sql'], ...(incomplete.length === 0 ? {} : { incomplete }) };
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RDO:';

/** What DOCU_GET is called with for a document: without a type it reads E, as it does by default. */
const calledWith = (document) => ({ id: document.id, object: document.object, language: document.language, type: document.type ?? 'E' });

/** The calls of DOCU_GET, one per document it reads: two documents asked may be one to it, the type given or not. */
const calls = [...new Map(asked.map((document) => [JSON.stringify(calledWith(document)), calledWith(document)])).values()];

/**
 * The ABAP that makes each of `calls`, the newest active version
 * (version_active_or_last other than L), and writes
 * `D<index>;<subrc>;<state>;<version>;<type>` and its lines.
 */
function helperSource(className) {
  const lower = className.toLowerCase();
  const reads = calls.flatMap((document, index) => [
    `    CLEAR: lines, head, state, doktyp.`,
    "    CALL FUNCTION 'DOCU_GET'",
    `      EXPORTING id = ${literal(document.id)} langu = ${literal(document.language)} typ = ${literal(document.type)}`,
    `                object = ${literal(document.object)}`,
    "                version_active_or_last = 'A'",
    '      IMPORTING dokstate = state head = head doktyp = doktyp',
    '      TABLES line = lines',
    '      EXCEPTIONS no_docu_on_screen = 1 no_docu_self_def = 2 no_docu_temp = 3 ret_code = 4 OTHERS = 5.',
    `    out->write( |${MARK}D${index};{ sy-subrc };{ state };{ head-tdversion };{ doktyp }| ).`,
    '    IF sy-subrc = 0.',
    '      LOOP AT lines INTO line.',
    `        out->write( |${MARK}L{ line-tdformat WIDTH = 2 }{ line-tdline }| ).`,
    '      ENDLOOP.',
    '    ENDIF.',
  ]);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    '    DATA lines TYPE STANDARD TABLE OF tline WITH DEFAULT KEY.',
    '    DATA line TYPE tline.',
    '    DATA head TYPE thead.',
    '    DATA state TYPE dokhl-dokstate.',
    '    DATA doktyp TYPE dokil-typ.',
    ...reads,
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** DOCU_GET's exceptions, by sy-subrc. */
const REFUSALS = {
  1: 'no document, or no active version',
  2: 'no document, or no active version (a document of its own definition)',
  3: 'no active version: the document is a temporary one',
  4: 'no active document: none in this language, or only a version that is not active',
  5: 'DOCU_GET failed',
};

/** The documents asked for, each as its call wrote it; no end mark is an error. */
function readOutput(output) {
  const written = new Map();
  let current;
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('D')) {
      const [index, subrc, state, version, type] = rest.slice(1).split(';');
      const document = calls[Number(index)];
      const base = { id: document.id, object: document.object, language: document.language };
      if (subrc.trim() === '0') {
        current = { ...base, type: String(type ?? '').trim(), version: Number(version), state: String(state ?? '').trim(), lines: [] };
      } else {
        current = { ...base, missing: REFUSALS[Number(subrc)] ?? `DOCU_GET answered sy-subrc ${subrc}` };
      }
      written.set(JSON.stringify(document), current);
    } else if (rest.startsWith('L') && current?.lines !== undefined) {
      current.lines.push(itfLine(rest.slice(1, 3).trimEnd(), rest.slice(3)));
    } else if (rest.startsWith('END')) {
      ended = true;
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  return asked.map((document) => written.get(JSON.stringify(calledWith(document)))).filter((document) => document !== undefined);
}

const read = await bySql();
if (read !== undefined) return stored(read);
if (!temporary.allowed) throw lacking('the documents', ['the SQL read (HandlerGetData: start the server with --enable-data-tools)', HELPER_WAY]);
const className = helperName('RDO');
const { result: documents, helper } = await inHelperClass(className, helperSource(className), 'Temporary: reads documentation', readOutput);
return stored({ documents, routes: ['temporary-class'], ...helper });

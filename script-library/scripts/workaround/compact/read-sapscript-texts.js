/**
 * @script read-sapscript-texts
 * @description Reads SAPscript texts, which ADT does not serve, with headers and lines;
 * stores each in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads SAPscript texts (standard texts of SO10, the long texts of documents and master data), which ADT does not serve: each text's header and lines with READ_TEXT, inside a temporary helper class, only where the server allows temporary objects (--allow-temporary-objects; else it says so and creates nothing): created in the package and under the name the server gives, run and deleted at the end, also when a step failed. Where the run's RFC destination allows RFC_READ_TEXT, the lines are read with it directly, no class created (no title or change then). A text named with a * pattern, or without its language, is first looked up in the text headers (STXH) with the SQL read where the server serves it (no class is created when none matches), else by the helper class itself. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RST_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there.",
 *   "properties": {
 *     "texts": {"type": "array", "items": {"type": "object", "properties": {"object": {"type": "string"}, "name": {"type": "string"}, "id": {"type": "string"}, "language": {"type": "string"}}, "required": ["object", "name", "id"]}, "description": "The texts, each { object, name, id, language? }: the text object (TEXT for a standard text), the text name (a * pattern finds every matching one), the text ID (ST for a standard text) and a one-letter SAP language key (absent: every language)."}
 *   },
 *   "required": ["texts"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { texts: [{ object, name, id, language, title?, changed_by?, changed_on?, lines } or { object, name, id, language?, missing }], route, class_name?, deleted?, delete_failed?, incomplete? }: the texts found, each with its lines, each the paragraph format (two characters) and the text; missing says why a text asked for by its full key was not read (no such text, or none among the headers served); route is rfc, sql, sql+rfc, sql+helper-class or helper-class; class_name is the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. It is stored unit by unit, each text a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with ReadResource; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result (the route, the helper class) are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "route": {"type": "string"},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored"]
 * }
 * @purpose Reads SAPscript texts, standard texts (SO10) and the long texts of business objects, by key or by name pattern.
 * @calls [HandlerCreate]
 * @calls [HandlerLock]
 * @calls [HandlerUpdate]
 * @calls [HandlerActivate]
 * @calls [HandlerProfileRun]
 * @calls [HandlerDelete]
 * @calls [HandlerGetData]
 * @calls WriteResource
 * @rfc [RFC_READ_TEXT]
 * @route rfc: rfc RFC_READ_TEXT; when texts named by their whole key, language included
 * @route sql+rfc: tool HandlerGetData, rfc RFC_READ_TEXT
 * @route sql+helper-class: tool HandlerGetData, temporary-class
 * @route helper-class: temporary-class
 * @kind onprem
 * @tables STXH
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-sapscript-texts';

/** The units the result is stored in: one text, each. */
const UNITS = {
  texts: {
    list: true,
    unit: (text) => `${text.object} ${text.name} ${text.id} ${text.language ?? '*'}`,
    holds: (text) => `text ${text.object} ${text.name} ${text.id}${text.language === undefined ? '' : `, language ${text.language}`}: ${text.lines === undefined ? `missing, ${oneLine(text.missing ?? 'not read')}` : `${text.lines.length} lines`}`,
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

/** `text` on one line: its line breaks as blanks. */
function oneLine(text) {
  return String(text).split('\r').join(' ').split('\n').join(' ');
}

/** Whether `text` can stand inside a quoted literal: no quote, no control character, not empty, at most `most`. */
function literalText(text, most) {
  if (text === '' || text.length > most) return false;
  for (const character of text) {
    if (character === "'" || character === '`' || character < ' ') return false;
  }
  return true;
}

const keys = [];
for (const [at, each] of (args.texts ?? []).entries()) {
  const where = `texts[${at}]`;
  const object = String(each?.object ?? '').trim().toUpperCase();
  const name = String(each?.name ?? '').trimEnd();
  const id = String(each?.id ?? '').trim().toUpperCase();
  if (!literalText(object, 10)) throw new Error(`${where}: object must be a text object, at most 10 characters, no quote`);
  if (!literalText(name, 70)) throw new Error(`${where}: name must be a text name or a pattern with *, at most 70 characters, no quote`);
  if (!literalText(id, 4)) throw new Error(`${where}: id must be a text ID, at most 4 characters, no quote`);
  let language;
  if (each?.language !== undefined) {
    language = String(each.language).trim().toUpperCase();
    if (language.length !== 1 || !literalText(language, 1)) throw new Error(`${where}: language must be a one-letter SAP language key (E, D, …)`);
  }
  // A text asked for twice is read once.
  if (!keys.some((key) => key.object === object && key.name === name && key.id === id && key.language === language)) keys.push({ object, name, id, language });
}
if (keys.length === 0) throw new Error('texts must name a text, at least one');
/** Whether every text is named by its full key: then no header is looked up. */
const exact = keys.every((key) => key.language !== undefined && !key.name.includes('*'));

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
    await call('HandlerCreate', { object_type: 'CLASS', class_name: className, package_name: temporary.package, description });
    created = true;
    const locked = await call('HandlerLock', { object_type: 'CLASS', action: 'lock', object_name: className });
    lockHandle = locked.lock_handle;
    await call('HandlerUpdate', { object_type: 'CLASS', class_name: className, source_code: source, lock_handle: lockHandle });
    await call('HandlerLock', { object_type: 'CLASS', action: 'unlock', object_name: className, lock_handle: lockHandle });
    lockHandle = undefined;
    await call('HandlerActivate', { object_type: 'CLASS', object_name: className });
    const ran = await call('HandlerProfileRun', { target_type: 'CLASS', class_name: className });
    result = read(String(ran.output ?? ''));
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
  return { result, helper: { class_name: className, ...deletion(deleteFailure) } };
}

/** What became of the helper class, as the answer says it: deleted, or left with the words of the deletion that failed. */
function deletion(failure) {
  return failure === undefined ? { deleted: true } : { deleted: false, delete_failed: String(failure?.message ?? failure) };
}

// ---- the texts -----------------------------------------------------------------

/** Whether `text` matches `wanted`, where * stands for any characters. */
function matches(wanted, text) {
  const parts = wanted.split('*');
  if (parts.length === 1) return wanted === text;
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!text.startsWith(first) || text.length < first.length + last.length || !text.endsWith(last)) return false;
  let at = first.length;
  for (const part of parts.slice(1, -1)) {
    const found = text.indexOf(part, at);
    if (found === -1 || found + part.length > text.length - last.length) return false;
    at = found + part.length;
  }
  return true;
}

/** `text` as a literal of ABAP and of its SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/**
 * `column LIKE` for a value where * stands for any characters: a _ or a %
 * of the value is itself, not a wildcard of LIKE, behind the escape
 * character.
 */
function likePattern(column, value) {
  if (!value.includes('_') && !value.includes('%')) return `${column} LIKE ${literal(value.split('*').join('%'))}`;
  const pattern = [...value].map((character) => (character === '*' ? '%' : '_%#'.includes(character) ? `#${character}` : character));
  return `${column} LIKE ${literal(pattern.join(''))} ESCAPE '#'`;
}

/**
 * The header table's condition, the same in the SQL read and in ABAP SQL,
 * as its parts: joined with blanks it is one condition, and in the helper
 * class each part is a line of its own.
 */
function conditionParts() {
  return keys.map((key, at) => {
    const name = key.name.includes('*') ? likePattern('tdname', key.name) : `tdname = ${literal(key.name)}`;
    const language = key.language === undefined ? '' : ` AND tdspras = ${literal(key.language)}`;
    return `${at === 0 ? '' : 'OR '}( tdobject = ${literal(key.object)} AND ${name} AND tdid = ${literal(key.id)}${language} )`;
  });
}

/** Whether a found text is one a key asked for, the same way on every route. */
function wanted(text) {
  return keys.some((key) => key.object === text.object && key.id === text.id && (key.language === undefined || key.language === text.language) && matches(key.name, text.name));
}

/** An ITF line as answered: the paragraph format in two characters, a blank, the text. */
function itfLine(format, text) {
  return `${String(format ?? '').padEnd(2)} ${String(text ?? '')}`.trimEnd();
}

/** `YYYYMMDD` as `YYYY-MM-DD`. */
function dayOf(date) {
  const day = String(date ?? '').trim();
  return day.length === 8 ? `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}` : day;
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RST:';

/**
 * The helper class: the texts `listed` (or, with none, those its own SELECT
 * of STXH finds), each read with READ_TEXT and written as
 * `X<subrc>;<object>;<id>;<language>;<changed on>;<changed by>;<name>`, its
 * title (`H`) and its lines (`L`).
 */
function helperSource(className, listed) {
  const lower = className.toLowerCase();
  const fill =
    listed === undefined
      ? ['    SELECT tdobject, tdname, tdid, tdspras FROM stxh', '      WHERE', ...conditionParts().map((part) => `        ${part}`), '      INTO CORRESPONDING FIELDS OF TABLE @texts.']
      : listed.map((text) => `    APPEND VALUE #( tdobject = ${literal(text.object)} tdid = ${literal(text.id)} tdspras = ${literal(text.language)}\n      tdname = ${literal(text.name)} ) TO texts.`);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    '    DATA texts TYPE STANDARD TABLE OF stxh WITH DEFAULT KEY.',
    '    DATA text TYPE stxh.',
    '    DATA header TYPE thead.',
    '    DATA lines TYPE STANDARD TABLE OF tline WITH DEFAULT KEY.',
    '    DATA line TYPE tline.',
    ...fill,
    '    LOOP AT texts INTO text.',
    '      CLEAR: header, lines.',
    "      CALL FUNCTION 'READ_TEXT'",
    '        EXPORTING id = text-tdid language = text-tdspras name = text-tdname object = text-tdobject',
    '        IMPORTING header = header',
    '        TABLES lines = lines',
    '        EXCEPTIONS id = 1 language = 2 name = 3 not_found = 4 object = 5 reference_check = 6',
    '                   wrong_access_to_archive = 7 OTHERS = 8.',
    `      out->write( |${MARK}X{ sy-subrc };{ text-tdobject };{ text-tdid };{ text-tdspras };{ header-tdldate };{ header-tdluser };{ text-tdname }| ).`,
    `      out->write( |${MARK}H{ header-tdtitle }| ).`,
    '      LOOP AT lines INTO line.',
    `        out->write( |${MARK}L{ line-tdformat WIDTH = 2 }{ line-tdline }| ).`,
    '      ENDLOOP.',
    '    ENDLOOP.',
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** READ_TEXT's exceptions, by sy-subrc. */
const REFUSALS = {
  1: 'no such text ID',
  2: 'no such language',
  3: 'no such text name',
  4: 'no such text',
  5: 'no such text object',
  6: 'its reference text cannot be read',
  7: 'it is archived and cannot be read',
  8: 'READ_TEXT failed',
};

/** The texts the class wrote, in its order; no end mark is an error. */
function readOutput(output) {
  const texts = [];
  let current;
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('END')) {
      ended = true;
    } else if (rest.startsWith('X')) {
      const fields = rest.slice(1).split(';');
      const text = (at) => String(fields[at] ?? '').trim();
      const key = { object: text(1), name: fields.slice(6).join(';').trimEnd(), id: text(2), language: text(3) };
      if (text(0) === '0') {
        current = { ...key, lines: [] };
        if (text(4) !== '' && text(4) !== '00000000') current.changed_on = dayOf(text(4));
        if (text(5) !== '') current.changed_by = text(5);
      } else {
        current = { ...key, missing: REFUSALS[Number(text(0))] ?? `READ_TEXT answered sy-subrc ${text(0)}` };
      }
      texts.push(current);
    } else if (rest.startsWith('H') && current?.lines !== undefined) {
      const title = rest.slice(1).trimEnd();
      if (title !== '') current.title = title;
    } else if (rest.startsWith('L') && current?.lines !== undefined) {
      current.lines.push(itfLine(rest.slice(1, 3).trimEnd(), rest.slice(3)));
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  // The keys of the answer in a fixed order: the title and change after the key.
  return texts.map((text) => {
    if (text.lines === undefined) return text;
    const { lines, ...head } = text;
    return { ...head, lines };
  });
}

/** The module that reads texts over RFC where allowed: lines only, no header. */
const READER = 'RFC_READ_TEXT';

/**
 * The texts `listed`, each with its lines, read with one call of the module
 * over the run's RFC conversation; a text it answers no line of is missing,
 * with the module's message where it sent one.
 */
async function textsByRfc(listed) {
  const outputs = await mcp.rfcCall(READER, {
    TEXT_LINES: listed.map((text) => ({ TDOBJECT: text.object, TDNAME: text.name, TDID: text.id, TDSPRAS: text.language })),
  });
  const plain = (value) => String(value ?? '').trim();
  return listed.map((text) => {
    // The module's messages about this text: those naming it in PARAMETER, and those naming none.
    const words = (outputs.MESSAGES ?? [])
      .filter((message) => plain(message.PARAMETER) === '' || String(message.PARAMETER ?? '').trimEnd() === text.name)
      .map((message) => plain(message.MESSAGE))
      .filter((message) => message !== '');
    const lines = (outputs.TEXT_LINES ?? [])
      .filter((line) => plain(line.TDOBJECT) === text.object && String(line.TDNAME ?? '').trimEnd() === text.name && plain(line.TDID) === text.id && plain(line.TDSPRAS) === text.language)
      .sort((first, second) => Number(plain(first.COUNTER)) - Number(plain(second.COUNTER)));
    if (lines.length === 0) return { ...text, missing: words.length === 0 ? `${READER} answered no line of it` : `${READER} answered no line of it: ${words.join('; ')}` };
    return { ...text, lines: lines.map((line) => itfLine(plain(line.TDFORMAT), String(line.TDLINE ?? ''))) };
  });
}

/** The texts found, and each text asked for by its full key that was not found, as missing. */
function withMissing(texts, incomplete) {
  const absent = keys
    .filter((key) => key.language !== undefined && !key.name.includes('*'))
    .filter((key) => !texts.some((text) => text.object === key.object && text.name === key.name && text.id === key.id && text.language === key.language))
    .map((key) => ({ ...key, missing: incomplete === undefined ? 'no such text' : `not found, but ${incomplete}` }));
  return [...texts, ...absent];
}

if (exact && callable(READER)) return stored({ texts: await textsByRfc(keys), route: 'rfc' });
if (exact) {
  if (!temporary.allowed) throw lacking('the texts', [`${READER} over RFC (an RFC destination whose allow list holds it)`, HELPER_WAY]);
  const className = helperName('RST');
  const { result: texts, helper } = await inHelperClass(className, helperSource(className, keys), 'Temporary: reads SAPscript texts', readOutput);
  return stored({ texts, route: 'helper-class', ...helper });
}
const read = await sqlRows(`SELECT tdobject, tdname, tdid, tdspras FROM stxh WHERE ${conditionParts().join(' ')}`, keys.length, 0, 'the text headers (STXH)');
const className = helperName('RST');
if (read.refused !== undefined) {
  if (!temporary.allowed) throw lacking('the text headers (STXH)', ['the SQL read (HandlerGetData: start the server with --enable-data-tools)', HELPER_WAY]);
  const { result: texts, helper } = await inHelperClass(className, helperSource(className, undefined), 'Temporary: reads SAPscript texts', readOutput);
  return stored({ texts: withMissing(texts.filter(wanted)), route: 'helper-class', ...helper });
}
const short = read.incomplete === undefined ? {} : { incomplete: [read.incomplete] };
const listed = read.rows
  .map((row) => ({ object: cell(row, 'TDOBJECT'), name: cell(row, 'TDNAME'), id: cell(row, 'TDID'), language: cell(row, 'TDSPRAS') }))
  .filter(wanted);
if (listed.length === 0) return stored({ texts: withMissing([], read.incomplete), route: 'sql', ...short });
if (callable(READER)) return stored({ texts: withMissing(await textsByRfc(listed), read.incomplete), route: 'sql+rfc', ...short });
if (!temporary.allowed) throw lacking('the texts', [`${READER} over RFC (an RFC destination whose allow list holds it)`, HELPER_WAY]);
const { result: texts, helper } = await inHelperClass(className, helperSource(className, listed), 'Temporary: reads SAPscript texts', readOutput);
return stored({ texts: withMissing(texts, read.incomplete), route: 'sql+helper-class', ...short, ...helper });

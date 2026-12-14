/**
 * @summary Reads SAPscript texts (standard texts of SO10, the long texts of
 * documents and master data), which no tool reads: each text's header and
 * lines with READ_TEXT, inside a temporary helper class it creates in $TMP,
 * runs and deletes at the end, also when a step failed. A text named with a
 * * pattern, or without its language, is first looked up in the text
 * headers (STXH) with the SQL read where the server serves it (no class is
 * created when none matches), else by the helper class itself.
 * @arg texts object[] The texts, each { object, name, id, language? }: the text object (TEXT for a standard text), the text name (a * pattern finds every matching one), the text ID (ST for a standard text) and a one-letter SAP language key (absent: every language).
 * @arg [package] string The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package).
 * @arg [transport] string The transport request for a package that is not local.
 * @returns { resources, next, route?, class_name?, deleted? }: the result is stored whole as one session resource, JSON { texts: [{ object, name, id, language, title?, changed_by?, changed_on?, lines } or { object, name, id, language?, missing }], route, class_name?, deleted? }: the texts found, each with its lines, each the paragraph format (two characters) and the text; missing says why a text asked for by its full key was not read; route is sql, sql+helper-class or helper-class; class_name is the helper class, deleted. The answer names that resource in resources with a line saying what it holds, and next says to read it with ReadResource; the route and the helper class are answered beside.
 * @calls HandlerCreate
 * @calls HandlerLock
 * @calls HandlerUpdate
 * @calls HandlerActivate
 * @calls HandlerProfileRun
 * @calls HandlerDelete
 * @calls [HandlerGetData]
 * @calls WriteResource
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/**
 * The answer (the library README, "What a script answers"): the whole result
 * stored as one session resource, and to the model only what it holds and
 * how to read it, beside the run's facts (its route, the helper class).
 */
async function stored(result) {
  const holds = `${result.texts.length} SAPscript texts, each with its header and lines or why it is missing`;
  const answer = await mcp.call(
    'WriteResource',
    { kind: 'transfer', text: JSON.stringify(result), description: `read-sapscript-texts / ${holds}`, mime_type: 'application/json' },
    { session: 0 },
  );
  const text = answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
  if (answer.isError) throw new Error(`WriteResource: ${text}`);
  const uri = JSON.parse(text).uri;
  const facts = {};
  for (const key of ['route', 'class_name', 'deleted', 'note']) if (result[key] !== undefined) facts[key] = result[key];
  return {
    ...facts,
    resources: [{ uri, holds }],
    next: [{ read: uri, for: 'the result as JSON: ReadResource with this uri' }],
  };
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
  keys.push({ object, name, id, language });
}
if (keys.length === 0) throw new Error('texts must name a text, at least one');
/** Whether every text is named by its full key: then no header is looked up. */
const exact = keys.every((key) => key.language !== undefined && !key.name.includes('*'));

const pkg = String(args.package ?? '$TMP').toUpperCase();
const transport = args.transport === undefined ? {} : { transport_request: String(args.transport).toUpperCase() };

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

/**
 * Every row of an SQL read, or undefined where the server serves no SQL read
 * or it answers an error. It asks for `expected` rows and, when SAP counts
 * more, reads again for all of them.
 */
async function sqlRows(sql, expected, key) {
  let rows = Math.min(Math.max(1, expected), MOST_ROWS);
  for (;;) {
    const answer = await mcp.call('HandlerGetData', { sql_query: sql, max_rows: rows, detail: 'medium' }, { session: key ?? 0 });
    if (answer.isError) return undefined;
    const structured = answer.structuredContent?.answer;
    let data;
    if (structured !== undefined && structured.kind !== 'unstructured') {
      if (structured.kind !== 'answer') return undefined;
      data = structured.data;
    } else {
      const text = textOf(answer);
      if (!text.startsWith('{')) return undefined;
      data = JSON.parse(text);
    }
    const listed = data?.rows ?? [];
    const total = data?.total_rows;
    if (listed.length < rows || rows >= MOST_ROWS || (typeof total === 'number' && total <= listed.length)) return listed;
    rows = Math.min(typeof total === 'number' ? total : rows * 2, MOST_ROWS);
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
  return `ZCL_TMP_${kind}_${suffix}`;
}

/**
 * Creates the class `className` with `source` (written under the lock it
 * takes and releases), activates and runs it, and hands its console output
 * to `read`; releases a lock still held and deletes the class at the end,
 * also when a step failed. An error says whether the class was deleted,
 * and names it when it was not.
 */
async function inHelperClass(className, source, description, read) {
  let created = false;
  let failure;
  let result;
  let lockHandle;
  try {
    await call('HandlerCreate', { object_type: 'CLASS', class_name: className, package_name: pkg, description, ...transport });
    created = true;
    const locked = await call('HandlerLock', { object_type: 'CLASS', action: 'lock', object_name: className });
    lockHandle = locked.lock_handle;
    await call('HandlerUpdate', { object_type: 'CLASS', class_name: className, source_code: source, lock_handle: lockHandle, ...transport });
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
      await call('HandlerDelete', { object_type: 'CLASS', class_name: className, ...transport });
    } catch (error) {
      deleteFailure = error;
    }
  }
  if (failure !== undefined) {
    const left = deleteFailure === undefined ? (created ? `; the helper class ${className} was deleted` : '') : `; the helper class ${className} could not be deleted: ${deleteFailure?.message ?? deleteFailure}`;
    throw new Error(`${failure?.message ?? failure}${left}`);
  }
  if (deleteFailure !== undefined) {
    throw new Error(`the helper class ${className} could not be deleted: ${deleteFailure?.message ?? deleteFailure}`);
  }
  return result;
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

/**
 * The header table's condition, the same in the SQL read and in ABAP SQL,
 * as its parts: joined with blanks it is one condition, and in the helper
 * class each part is a line of its own.
 */
function conditionParts() {
  return keys.map((key, at) => {
    const name = key.name.includes('*') ? `tdname LIKE '${key.name.split('*').join('%')}'` : `tdname = '${key.name}'`;
    const language = key.language === undefined ? '' : ` AND tdspras = '${key.language}'`;
    return `${at === 0 ? '' : 'OR '}( tdobject = '${key.object}' AND ${name} AND tdid = '${key.id}'${language} )`;
  });
}

/** Whether a found text is one a key asked for, beyond what LIKE matched (an _ matches any character there). */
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
      : listed.map((text) => `    APPEND VALUE #( tdobject = '${text.object}' tdid = '${text.id}' tdspras = '${text.language}'\n      tdname = '${text.name}' ) TO texts.`);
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

/** The texts found, and each text asked for by its full key that was not found, as missing. */
function withMissing(texts) {
  const absent = keys
    .filter((key) => key.language !== undefined && !key.name.includes('*'))
    .filter((key) => !texts.some((text) => text.object === key.object && text.name === key.name && text.id === key.id && text.language === key.language))
    .map((key) => ({ ...key, missing: 'no such text' }));
  return [...texts, ...absent];
}

if (exact) {
  const className = helperName('RST');
  const texts = await inHelperClass(className, helperSource(className, keys), 'Temporary: reads SAPscript texts', readOutput);
  return stored({ texts, route: 'helper-class', class_name: className, deleted: true });
}
const rows = await sqlRows(`SELECT tdobject, tdname, tdid, tdspras FROM stxh WHERE ${conditionParts().join(' ')}`, keys.length, 0);
const className = helperName('RST');
if (rows === undefined) {
  const texts = await inHelperClass(className, helperSource(className, undefined), 'Temporary: reads SAPscript texts', readOutput);
  return stored({ texts: withMissing(texts.filter(wanted)), route: 'helper-class', class_name: className, deleted: true });
}
const listed = rows
  .map((row) => ({ object: cell(row, 'TDOBJECT'), name: cell(row, 'TDNAME'), id: cell(row, 'TDID'), language: cell(row, 'TDSPRAS') }))
  .filter(wanted);
if (listed.length === 0) return stored({ texts: withMissing([]), route: 'sql' });
const texts = await inHelperClass(className, helperSource(className, listed), 'Temporary: reads SAPscript texts', readOutput);
return stored({ texts: withMissing(texts), route: 'sql+helper-class', class_name: className, deleted: true });

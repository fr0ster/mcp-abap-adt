/**
 * @script read-sapscript-texts
 * @description Reads SAPscript texts, which ADT does not serve: their headers from STXH and their
 * lines over RFC or inside a temporary class, by key or by name pattern; returns { summary, data },
 * what was not read said first in the summary.
 * @input {
 *   "type": "object",
 *   "description": "Reads SAPscript texts (standard texts of SO10, the long texts of documents and master data), which ADT does not serve. Each text is read by the routes in this order, each only for what the ones before it did not give. The headers — the texts a * pattern or a missing language names, and each text's title, creation and last change — from the text header table STXH by the SQL read where the server serves it (--enable-data-tools), one read for every text; where it serves none (a release without the data preview), by RFC_READ_TABLE where the run's RFC destination allows it, its limits kept (a row it refuses as wider than 512 characters: the fields in parts, each the row's key and one field, joined on the key; a condition line of 72: the condition in lines). A text STXH counts no line of is answered with none. Where no table read gives a key's headers (neither serves them, or its condition is longer than a line of RFC_READ_TABLE), a temporary class selects STXH for it, only where the server allows temporary objects (--allow-workaround; else nothing is created); without the class a text named by its whole key is read by its lines alone (its title, creation and change said unread) and a pattern is said unread. The lines by RFC_READ_TEXT, one call for every text, where the RFC destination allows it; a text it answers no line of, and every text where it is not allowed, by READ_TEXT inside a temporary class (where the class selects STXH and RFC_READ_TEXT is not allowed, the same class reads the lines). A temporary class is created in the package and under the name the server gives (the server's prefix, RST_ and 8 hex digits), run as the user, its result read from its console output, and deleted at the end, also when a step failed; after one that failed no other is created. A route refused for one text leaves the others read.",
 *   "properties": {
 *     "texts": {"type": "array", "items": {"type": "object", "properties": {"object": {"type": "string"}, "name": {"type": "string"}, "id": {"type": "string"}, "language": {"type": "string"}}, "required": ["object", "name", "id"]}, "description": "The texts, each { object, name, id, language? }: the text object (TEXT for a standard text), the text name (a * pattern finds every matching one; a _ or a % in it is itself), the text ID (ST for a standard text) and a one-letter SAP language key (absent: every language)."}
 *   },
 *   "required": ["texts"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: unread first, only where something was not read — each { what, texts?, why, how? }: what was not read, the texts it concerns (OBJECT NAME ID LANGUAGE, * for every language), why, and how to get it (the option or the allow list entry that opens a route); then texts (the number of texts in data), lines (their lines in all), absent (each text asked for by its whole key that was not found, { object, name, id, language, why }), routes, those that gave something, and by_route, each { route, gave, texts }: the route (sql; rfc-table where the server serves no SQL read; rfc; temporary-class), what it gave and for how many texts; and class_name, deleted and delete_failed? where a temporary class was created: deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name. data: each text found { object, name, id, language, title?, style?, form?, created_on?, created_by?, changed_on?, changed_by?, pages?, windows?, lines, lines_unread? } in the order of object, name, id and language: title, style, form, creation and last change (YYYY-MM-DD and the user) from STXH, absent where the text has none or where unread names them; for a form (object FORM), pages (each { name, next?, description?, windows: [{ window, index?, left, top, width, height }] }) and windows (each { name, type?, paragraph?, description? }) read from its control commands (/: PAGE, /: WINDOW), the lines kept as they are; lines each the paragraph format (two characters) and the text; lines_unread, where its lines were not read, says why (lines is then absent).",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "array"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads SAPscript texts, standard texts (SO10) and the long texts of business objects, by key or by name pattern.
 * @calls [HandlerGetData]
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @rfc [RFC_READ_TABLE]
 * @rfc [RFC_READ_TEXT]
 * @route sql+rfc: tool HandlerGetData, rfc RFC_READ_TEXT
 * @route rfc-table+rfc: rfc RFC_READ_TABLE, rfc RFC_READ_TEXT; when the server serves the SQL read nowhere (a release without the data preview): the headers by RFC_READ_TABLE
 * @route rfc: rfc RFC_READ_TEXT; when texts named by their whole key, language included, their title, creation and change unread
 * @route sql+temporary-class: tool HandlerGetData, temporary-class
 * @route rfc-table+temporary-class: rfc RFC_READ_TABLE, temporary-class; when the server serves the SQL read nowhere: the headers by RFC_READ_TABLE
 * @route temporary-class: temporary-class
 * @kind onprem
 * @tables STXH, SEOCLASS
 * @set compact
 * @group workaround
 */

// ---- the tools of this set ---------------------------------------------------

/** The tools this script calls, by what it does with them: the one place core and compact differ. */
const TOOLS = {
  sql: (statement, rows) => ['HandlerGetData', { sql_query: statement, max_rows: rows, detail: 'medium' }],
  create: (className, pkg, description) => ['HandlerWrite', { action: 'create', object_type: 'CLASS', object_name: className, package_name: pkg, description, final: true }],
  /** Writes the class's source under a lock it takes and releases (HandlerWrite's update takes a lock handle). */
  write: async (className, source) => {
    const locked = await call(['HandlerWrite', { action: 'lock', object_type: 'CLASS', object_name: className }]);
    const unlock = ['HandlerWrite', { action: 'unlock', object_type: 'CLASS', object_name: className, lock_handle: locked.lock_handle }];
    let failure;
    try {
      await call(['HandlerWrite', { action: 'update', object_type: 'CLASS', object_name: className, source_code: source, lock_handle: locked.lock_handle }]);
    } catch (error) {
      failure = error;
    }
    try {
      await call(unlock);
    } catch (error) {
      // A failed write is told before a failed release.
      if (failure === undefined) throw error;
    }
    if (failure !== undefined) throw failure;
  },
  activate: (className) => ['HandlerWrite', { action: 'activate', object_type: 'CLASS', object_name: className }],
  run: (className) => ['HandlerRun', { action: 'run', object_type: 'CLASS', object_name: className }],
  remove: (className) => ['HandlerWrite', { action: 'delete', object_type: 'CLASS', object_name: className }],
};

/** The SQL read, as the answer names it. */
const SQL_TOOL = 'HandlerGetData';

// ---- calls -----------------------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** `text` on one line: its line breaks as blanks. */
function oneLine(text) {
  return String(text).split('\r').join(' ').split('\n').join(' ').trim();
}

/** The words of an error. */
function wordsOf(error) {
  return oneLine(error?.message ?? error);
}

/** A tool's answer: its structured data, else its text as JSON (or the text). Throws on an error. */
async function call([tool, input], key) {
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

// ---- the request ---------------------------------------------------------------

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

/** Whether a key names one text: its whole key, language included, no pattern. */
const whole = (key) => key.language !== undefined && !key.name.includes('*');

/** Where and under which name a temporary class may be created: the server's rule (`mcp.temporaryObjects`). */
const temporary = mcp.temporaryObjects;

/** Whether the run can call `module`: an RFC connection, and the module on the operator's allow list. */
const callable = (module) => mcp.rfc.connected && mcp.rfc.modules.includes(module);

/** The module that reads the lines over RFC. */
const READER = 'RFC_READ_TEXT';

/** How each route is opened, as an unread fact says it. */
const HOW = {
  sql: 'start the server with --enable-data-tools (and, where restrictions.allowed-tables is set, allow STXH)',
  temporary: 'start the server with --allow-workaround',
};

/** How the RFC route of `module` is opened, as an unread fact says it. */
function rfcHow(module) {
  return mcp.rfc.connected ? `${module} on the RFC destination's allow list` : `an RFC destination with ${module} on its allow list`;
}

/** Why the RFC route of `module` is closed, in words. */
function rfcWhy(module) {
  return mcp.rfc.connected ? `${module} is not on the RFC destination's allow list` : `the run's connection is no RFC one, so ${module} cannot be called`;
}

/** The error of a read with no way here: what it needs, and each way it could take. */
function lacking(need, ways) {
  return new Error(`${need}: this read needs ${ways.join(', or ')}; none is there, so nothing was read and nothing was created`);
}

// ---- the SQL read ----------------------------------------------------------------

/** The largest row count SAP's SQL read accepts. */
const MOST_ROWS = 2147483646;

/**
 * Whether an SQL read's error says the server serves no SQL read at all:
 * the tool is not in the run's tools, or SAP has no data preview (its
 * endpoint answers 404, as a release without it does). A read the server
 * serves and refuses — a table outside the operator's lists, SAP's
 * authority — is no such answer.
 */
function notServed(answer, text) {
  if (text.includes(`Tool ${SQL_TOOL} not found`)) return true;
  if (!text.startsWith('{')) return false;
  let error;
  try {
    error = JSON.parse(text);
  } catch {
    return false;
  }
  return error?.status === 404 && String(error?.request?.url ?? '').includes('/datapreview/');
}

/** What an SQL read answered: its rows and the count SAP gave, or, where it answered no table, the words of the refusal (`notServed` where the server serves no SQL read). */
function tableOf(answer) {
  const text = textOf(answer);
  const refused = (words) => ({ refused: oneLine(words) });
  if (answer.isError) return notServed(answer, text) ? { ...refused(text), notServed: true } : refused(text);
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
    const [tool, input] = TOOLS.sql(sql, rows);
    const answer = await mcp.call(tool, input, { session: key ?? 0 });
    const table = tableOf(answer);
    if (table.refused !== undefined && best === undefined) {
      return { refused: `${what}: the read was refused: ${table.refused}`, ...(table.notServed ? { notServed: table.refused } : {}) };
    }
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

// ---- RFC_READ_TABLE, where the server serves no SQL read --------------------

/** The function module that reads a table where the server serves no SQL read. */
const READ_TABLE = 'RFC_READ_TABLE';

/** The longest line of RFC_READ_TABLE's condition (OPTIONS, RFC_DB_OPT-TEXT). */
const OPTION_WIDTH = 72;

/** The fields that tell a row of each table from the others: what the parts of a split read are joined on. */
const ROW_KEYS = { STXH: ['TDOBJECT', 'TDNAME', 'TDID', 'TDSPRAS'] };

/**
 * A condition as RFC_READ_TABLE's lines: its words, a quoted literal one
 * word, packed into lines of at most OPTION_WIDTH; undefined where one
 * word is longer than a line.
 */
function optionLines(condition) {
  const words = [];
  let word = '';
  let quoted = false;
  for (const character of condition) {
    if (character === "'") quoted = !quoted;
    if (character === ' ' && !quoted) {
      if (word !== '') words.push(word);
      word = '';
    } else {
      word += character;
    }
  }
  if (word !== '') words.push(word);
  const lines = [];
  let line = '';
  for (const each of words) {
    if (each.length > OPTION_WIDTH) return undefined;
    if (line === '') line = each;
    else if (line.length + 1 + each.length <= OPTION_WIDTH) line += ` ${each}`;
    else {
      lines.push(line);
      line = each;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

/** A row RFC_READ_TABLE answered, cut by its FIELDS (offset and length): a record of field names. */
function recordOf(wa, fields) {
  const record = {};
  for (const field of fields) {
    const offset = Number(field.OFFSET);
    record[String(field.FIELDNAME).trim()] = String(wa ?? '').slice(offset, offset + Number(field.LENGTH));
  }
  return record;
}

/** One call of RFC_READ_TABLE: its outputs, or `thrown` with what the call rejected with. */
async function readTableCall(table, fields, options) {
  try {
    return {
      outputs: await mcp.rfcCall(READ_TABLE, {
        QUERY_TABLE: table,
        FIELDS: fields.map((field) => ({ FIELDNAME: field })),
        OPTIONS: options.map((line) => ({ TEXT: line })),
      }),
    };
  } catch (thrown) {
    return { thrown };
  }
}

/**
 * The rows of `read.table` that meet `read.where`, its `read.fields`, read
 * with RFC_READ_TABLE, the condition in lines of 72. A row wider than the
 * module answers (512 characters: it raises DATA_BUFFER_EXCEEDED) is read
 * in parts, each the row's key and one field, joined on the key; a row a
 * part lacks (the table changed between the parts) is left out and said
 * in `incomplete`. What it cannot ask or SAP refuses is `refused` with the
 * words.
 */
async function rowsByReadTable(read, what) {
  const options = read.where === undefined ? undefined : optionLines(read.where);
  if (options === undefined) return { refused: `${what}: a word of the condition is longer than a line of ${READ_TABLE} (${OPTION_WIDTH} characters)`, how: 'a pattern of fewer characters' };
  const refusedBy = (thrown) => ({ refused: `${what}: ${READ_TABLE} refused the read: ${oneLine(thrown?.message ?? thrown)}`, how: `what ${READ_TABLE}'s refusal names, changed in SAP` });
  const whole = await readTableCall(read.table, read.fields, options);
  if (whole.outputs !== undefined) return { rows: (whole.outputs.DATA ?? []).map((row) => recordOf(row.WA, whole.outputs.FIELDS ?? [])) };
  if (whole.thrown?.key !== 'DATA_BUFFER_EXCEEDED') return refusedBy(whole.thrown);
  const rowKeys = ROW_KEYS[read.table];
  const parts = read.fields.filter((field) => !rowKeys.includes(field)).map((field) => [...rowKeys, field]);
  const joined = new Map();
  const seen = new Map();
  for (const part of parts) {
    const answered = await readTableCall(read.table, part, options);
    if (answered.outputs === undefined) return refusedBy(answered.thrown);
    for (const row of answered.outputs.DATA ?? []) {
      const record = recordOf(row.WA, answered.outputs.FIELDS ?? []);
      const key = rowKeys.map((field) => record[field].trim()).join('\n');
      joined.set(key, { ...(joined.get(key) ?? {}), ...record });
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  const complete = [...joined.keys()].filter((key) => seen.get(key) === parts.length);
  const left = joined.size - complete.length;
  const rows = complete.map((key) => joined.get(key));
  if (left === 0) return { rows };
  return { rows, incomplete: `${what}: ${left} ${left === 1 ? 'row was' : 'rows were'} missing from a part of the read, split for ${READ_TABLE}, and ${left === 1 ? 'was' : 'were'} left out: the table changed between the parts` };
}

/** The SQL read's words where the server serves none: then the table is read with RFC_READ_TABLE. */
let sqlNotServed;

/** The route the table was read by: the SQL read, or RFC_READ_TABLE where the server serves none. */
const tableRoute = () => (sqlNotServed === undefined ? 'sql' : 'rfc-table');

/**
 * The rows of one table read: by the SQL read (`read.sql`), and where the
 * server serves none, with RFC_READ_TABLE (`read.table`, `read.fields`,
 * `read.where`) where the allow list holds it. `refused` with the words
 * where neither reads it, `how` saying what opens a route.
 */
async function tableRows(read, expected, key, what) {
  if (sqlNotServed === undefined) {
    const answered = await sqlRows(read.sql, expected, key, what);
    if (answered.notServed === undefined) return answered.refused === undefined ? answered : { ...answered, how: HOW.sql };
    sqlNotServed = answered.notServed;
  }
  if (!callable(READ_TABLE)) {
    return {
      refused: `${what}: the server serves no SQL read (${sqlNotServed}), and ${rfcWhy(READ_TABLE)}`,
      how: mcp.rfc.connected ? `${READ_TABLE} on the RFC destination's allow list` : `start the server with --enable-data-tools on a release with the data preview, or an RFC destination with ${READ_TABLE} on its allow list`,
    };
  }
  return rowsByReadTable(read, what);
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
 * `value` as an SQL expression with no blank inside a quoted text: its words
 * joined by concat_with_space, each run of blanks as its length. SAP makes a
 * run of blanks in a quoted text one, and cuts a longer statement at a blank
 * or a > inside it (measured, 2026-12-31).
 */
function spacedText(value) {
  const [first, ...rest] = value.trimEnd().split(' ');
  let text = literal(rest.length > 0 && first === '' ? ' ' : first);
  let blanks = 1;
  for (const word of rest) {
    if (word === '') {
      blanks += 1;
      continue;
    }
    text = `concat_with_space( ${text}, ${literal(word)}, ${blanks} )`;
    blanks = 1;
  }
  return text;
}

/**
 * The statement `build` writes: within 255 characters SAP cuts nothing, so
 * a name whose blanks are single goes as a plain quoted text ('short'); in a
 * longer one no blank is quoted ('long'). A system before 7.51 has no
 * concat_with_space.
 */
function fitted(build) {
  const short = build('short');
  return short.length <= 255 ? short : build('long');
}

/** Whether `value` reaches SAP as it is inside a quoted text of a statement `bySql` ('short'). */
const quotable = (value, bySql) => bySql === 'short' && !value.startsWith(' ') && !value.includes('  ');

/**
 * `column LIKE` for a value where * stands for any characters: a _ or a %
 * of the value is itself, not a wildcard of LIKE, behind the escape
 * character. With `bySql`, for the SQL read, a blank or a > is written as _,
 * as spacedText says why; what that finds besides is left out by the exact
 * comparison of the rows.
 */
function likePattern(column, value, bySql) {
  const sent = (character) => (bySql && (character === ' ' || character === '>') ? '_' : character);
  if (!value.includes('_') && !value.includes('%')) return `${column} LIKE ${literal([...value].map((character) => (character === '*' ? '%' : sent(character))).join(''))}`;
  const pattern = [...value].map((character) => (character === '*' ? '%' : '_%#'.includes(character) ? `#${character}` : sent(character)));
  return `${column} LIKE ${literal(pattern.join(''))} ESCAPE '#'`;
}

/** `column` is `value`: with `bySql`, no blank inside a quoted text, and one with a > as {@link likePattern} writes it. */
function equals(column, value, bySql) {
  if (quotable(value, bySql)) return `${column} = ${literal(value)}`;
  if (bySql && value.includes('>')) return likePattern(column, value, bySql);
  return `${column} = ${bySql ? spacedText(value) : literal(value)}`;
}

/**
 * The header table's condition for `of`, the same in the SQL read, in
 * RFC_READ_TABLE and in ABAP SQL, as its parts: joined with blanks it is
 * one condition, and in the temporary class each part is a line of its own.
 * `bySql` is for the SQL read alone: its blanks (see likePattern).
 */
function conditionParts(of, bySql = false) {
  return of.map((key, at) => {
    const name = key.name.includes('*') ? likePattern('tdname', key.name, bySql) : equals('tdname', key.name, bySql);
    const language = key.language === undefined ? '' : ` AND tdspras = ${literal(key.language)}`;
    return `${at === 0 ? '' : 'OR '}( tdobject = ${literal(key.object)} AND ${name} AND tdid = ${literal(key.id)}${language} )`;
  });
}

/** Whether a found text is one a key asked for, the same way on every route. */
function wanted(text) {
  return keys.some((key) => key.object === text.object && key.id === text.id && (key.language === undefined || key.language === text.language) && matches(key.name, text.name));
}

/** A text's key as one string: what tells texts apart. */
const keyOf = (text) => `${text.object}\n${text.name}\n${text.id}\n${text.language}`;

/** A text or a key as the summary names it: OBJECT NAME ID LANGUAGE, * for every language. */
const named = (text) => `${text.object} ${text.name} ${text.id} ${text.language ?? '*'}`;

/** An ITF line as answered: the paragraph format in two characters, a blank, the text. */
function itfLine(format, text) {
  return `${String(format ?? '').padEnd(2)} ${String(text ?? '')}`.trimEnd();
}

/** `YYYYMMDD` as `YYYY-MM-DD`; nothing for an initial date. */
function dayOf(date) {
  const day = String(date ?? '').trim();
  if (day === '' || day === '00000000') return undefined;
  return day.length === 8 ? `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}` : day;
}

/** A text's title, style, form, creation and last change, each where it has one. */
function headerFacts(title, style, form, createdOn, createdBy, changedOn, changedBy) {
  const facts = {};
  const put = (field, value) => {
    if (value !== undefined && value !== '') facts[field] = value;
  };
  put('title', String(title ?? '').trim());
  put('style', String(style ?? '').trim());
  put('form', String(form ?? '').trim());
  put('created_on', dayOf(createdOn));
  put('created_by', String(createdBy ?? '').trim());
  put('changed_on', dayOf(changedOn));
  put('changed_by', String(changedBy ?? '').trim());
  return facts;
}

/** The columns of STXH this script reads. */
const HEADER_COLUMNS = 'tdobject, tdname, tdid, tdspras, tdtitle, tdstyle, tdform, tdfdate, tdfuser, tdldate, tdluser, tdtxtlines';

/** A text from a row of STXH (by the SQL read or RFC_READ_TABLE): its key, its header, and how many lines STXH counts. */
function textOfRow(row) {
  const text = { object: cell(row, 'TDOBJECT').trim(), name: cell(row, 'TDNAME'), id: cell(row, 'TDID').trim(), language: cell(row, 'TDSPRAS').trim() };
  const counted = cell(row, 'TDTXTLINES').trim();
  return {
    ...text,
    header: headerFacts(cell(row, 'TDTITLE'), cell(row, 'TDSTYLE'), cell(row, 'TDFORM'), cell(row, 'TDFDATE'), cell(row, 'TDFUSER'), cell(row, 'TDLDATE'), cell(row, 'TDLUSER')),
    ...(counted === '' ? {} : { counted: Number(counted) }),
  };
}

/**
 * The lines of each of `listed`, read with one call of RFC_READ_TEXT over
 * the run's RFC conversation: `lines` by text key; `words` the module's
 * messages about each text it answered no line of; `failed` the words where
 * the call itself failed.
 */
async function linesByRfc(listed) {
  let outputs;
  try {
    outputs = await mcp.rfcCall(READER, {
      TEXT_LINES: listed.map((text) => ({ TDOBJECT: text.object, TDNAME: text.name, TDID: text.id, TDSPRAS: text.language })),
    });
  } catch (thrown) {
    return { failed: `${READER} failed: ${wordsOf(thrown)}` };
  }
  const plain = (value) => String(value ?? '').trim();
  const lines = new Map();
  const words = new Map();
  for (const text of listed) {
    const found = (outputs.TEXT_LINES ?? [])
      .filter((line) => plain(line.TDOBJECT) === text.object && String(line.TDNAME ?? '').trimEnd() === text.name && plain(line.TDID) === text.id && plain(line.TDSPRAS) === text.language)
      .sort((first, second) => Number(plain(first.COUNTER)) - Number(plain(second.COUNTER)));
    if (found.length > 0) {
      lines.set(keyOf(text), found.map((line) => itfLine(plain(line.TDFORMAT), String(line.TDLINE ?? ''))));
      continue;
    }
    // The module's messages about this text: those naming it in PARAMETER, and those naming none.
    const said = (outputs.MESSAGES ?? [])
      .filter((message) => plain(message.PARAMETER) === '' || String(message.PARAMETER ?? '').trimEnd() === text.name)
      .map((message) => plain(message.MESSAGE))
      .filter((message) => message !== '');
    words.set(keyOf(text), said.length === 0 ? `${READER} answered no line of it` : `${READER} answered no line of it: ${said.join('; ')}`);
  }
  return { lines, words };
}

// ---- the temporary class ------------------------------------------------------------

/** A class name that says what it is, unlikely to meet another's: 8 hex digits. */
function className(kind) {
  let suffix = '';
  for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
  return `${temporary.prefix}${kind}_${suffix}`;
}

/**
 * Creates the class `name` with `source`, activates and runs it, and
 * answers its console output; deletes the class at the end, also when a
 * step failed. It answers `{ output, helper }` or `{ failed, helper }`,
 * `failed` the words of the failed step and of what became of the class.
 */
async function inClass(name, source, description) {
  let created = false;
  let createFailed = false;
  let failure;
  let output;
  try {
    try {
      await call(TOOLS.create(name, temporary.package, description));
    } catch (error) {
      // A create may have written the class and still answered an error: the delete below is tried all the same.
      createFailed = true;
      throw error;
    }
    created = true;
    await TOOLS.write(name, source);
    await call(TOOLS.activate(name));
    const ran = await call(TOOLS.run(name));
    output = String(ran.output ?? '');
  } catch (error) {
    failure = error;
  }
  // The class goes, whatever happened above.
  let deleteFailure;
  if (created || createFailed) {
    try {
      await call(TOOLS.remove(name));
    } catch (error) {
      deleteFailure = error;
    }
  }
  const deleteWords = deleteFailure === undefined ? undefined : created ? wordsOf(deleteFailure) : `after the failed create: ${wordsOf(deleteFailure)}`;
  const helper = created || createFailed ? { class_name: name, ...(deleteWords === undefined ? { deleted: true } : { deleted: false, delete_failed: deleteWords }) } : {};
  if (failure !== undefined) {
    const left = deleteWords === undefined ? `; the temporary class ${name} was deleted` : `; the temporary class ${name} could not be deleted: ${deleteWords}`;
    return { failed: `the temporary class failed: ${wordsOf(failure)}${left}`, failure: wordsOf(failure), createRefused: createFailed, helper };
  }
  return { output, helper };
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RST:';

/**
 * The class. Where `selectFor` names keys (those no table read gave the
 * headers of), it selects their rows of STXH and writes each as
 * `R<object>;<id>;<language>;<created on>;<created by>;<changed on>;<changed by>;<lines counted>;<name>`
 * and its title (`T`); with `linesOfRows`, it reads each row STXH counts a
 * line of with READ_TEXT too, but those `done` names (their lines read
 * before). It reads the texts `listed` with READ_TEXT.
 * Each text READ_TEXT reads is written as
 * `X<subrc>;<object>;<id>;<language>;<created on>;<created by>;<changed on>;<changed by>;<name>`,
 * its title (`H`) and its lines (`L`).
 */
function classSource(name, { listed, selectFor, linesOfRows, done = [] }) {
  const lower = name.toLowerCase();
  const appendTo = (table) => (text) => `    APPEND VALUE #( tdobject = ${literal(text.object)} tdid = ${literal(text.id)} tdspras = ${literal(text.language)}\n      tdname = ${literal(text.name)} ) TO ${table}.`;
  const append = [...listed.map(appendTo('texts')), ...done.map(appendTo('done'))];
  const select =
    selectFor.length === 0
      ? []
      : [
          '    SELECT * FROM stxh',
          '      WHERE',
          ...conditionParts(selectFor).map((part) => `        ${part}`),
          '      INTO TABLE @rows.',
          '    LOOP AT rows INTO row.',
          `      out->write( |${MARK}R{ row-tdobject };{ row-tdid };{ row-tdspras };{ row-tdfdate };{ row-tdfuser };{ row-tdldate };{ row-tdluser };{ row-tdstyle };{ row-tdform };{ row-tdtxtlines };{ row-tdname }| ).`,
          `      out->write( |${MARK}T{ row-tdtitle }| ).`,
          ...(linesOfRows
            ? [
                '      IF row-tdtxtlines <> 0 AND NOT line_exists( done[ tdobject = row-tdobject tdname = row-tdname tdid = row-tdid tdspras = row-tdspras ] )',
                '          AND NOT line_exists( texts[ tdobject = row-tdobject tdname = row-tdname tdid = row-tdid tdspras = row-tdspras ] ).',
                '        APPEND row TO texts.',
                '      ENDIF.',
              ]
            : []),
          '    ENDLOOP.',
        ];
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    '    DATA rows TYPE STANDARD TABLE OF stxh WITH DEFAULT KEY.',
    '    DATA row TYPE stxh.',
    '    DATA texts TYPE STANDARD TABLE OF stxh WITH DEFAULT KEY.',
    '    DATA done TYPE STANDARD TABLE OF stxh WITH DEFAULT KEY.',
    '    DATA text TYPE stxh.',
    '    DATA header TYPE thead.',
    '    DATA lines TYPE STANDARD TABLE OF tline WITH DEFAULT KEY.',
    '    DATA line TYPE tline.',
    ...append,
    ...select,
    '    LOOP AT texts INTO text.',
    '      CLEAR: header, lines.',
    "      CALL FUNCTION 'READ_TEXT'",
    '        EXPORTING id = text-tdid language = text-tdspras name = text-tdname object = text-tdobject',
    '        IMPORTING header = header',
    '        TABLES lines = lines',
    '        EXCEPTIONS id = 1 language = 2 name = 3 not_found = 4 object = 5 reference_check = 6',
    '                   wrong_access_to_archive = 7 OTHERS = 8.',
    `      out->write( |${MARK}X{ sy-subrc };{ text-tdobject };{ text-tdid };{ text-tdspras };{ header-tdfdate };{ header-tdfuser };{ header-tdldate };{ header-tdluser };{ text-tdname }| ).`,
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

/**
 * What the class wrote: `rows`, the rows of STXH it selected, each a record
 * as the table reads give one; `texts`, those READ_TEXT read, in its order,
 * each `{ object, name, id, language, lines }` or `{ …, refused }`. No end
 * mark is an error.
 */
function readOutput(output) {
  const rows = [];
  const texts = [];
  let current;
  let row;
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('END')) {
      ended = true;
    } else if (rest.startsWith('R')) {
      const fields = rest.slice(1).split(';');
      const field = (index) => String(fields[index] ?? '');
      row = {
        TDOBJECT: field(0),
        TDID: field(1),
        TDSPRAS: field(2),
        TDFDATE: field(3),
        TDFUSER: field(4),
        TDLDATE: field(5),
        TDLUSER: field(6),
        TDSTYLE: field(7),
        TDFORM: field(8),
        TDTXTLINES: field(9),
        TDNAME: fields.slice(10).join(';').trimEnd(),
        TDTITLE: '',
      };
      rows.push(row);
    } else if (rest.startsWith('T') && row !== undefined) {
      row.TDTITLE = rest.slice(1);
    } else if (rest.startsWith('X')) {
      const fields = rest.slice(1).split(';');
      const field = (index) => String(fields[index] ?? '').trim();
      const key = { object: field(1), name: fields.slice(8).join(';').trimEnd(), id: field(2), language: field(3) };
      current = field(0) === '0' ? { ...key, lines: [] } : { ...key, refused: REFUSALS[Number(field(0))] ?? `READ_TEXT answered sy-subrc ${field(0)}` };
      texts.push(current);
    } else if (rest.startsWith('L') && current?.lines !== undefined) {
      current.lines.push(itfLine(rest.slice(1, 3).trimEnd(), rest.slice(3)));
    }
  }
  if (!ended) throw new Error('the temporary class wrote no end mark: its output is incomplete');
  return { rows, texts };
}

// ---- a form's layout ---------------------------------------------------------------

/**
 * The clauses of a control command (`/:`): split at each `;` outside
 * quotes, each clause its words; a quoted word is its text, quotes taken
 * away (what follows a closing quote joins it: `'0.5'CM` is `0.5CM`).
 */
function clausesOf(command) {
  const clauses = [];
  let words = [];
  let word = '';
  let quoted = false;
  let inQuote = false;
  const endWord = () => {
    if (word !== '' || quoted) words.push(word);
    word = '';
    quoted = false;
  };
  const endClause = () => {
    endWord();
    if (words.length > 0) clauses.push(words);
    words = [];
  };
  for (const char of command) {
    if (inQuote) {
      if (char === "'") inQuote = false;
      else word += char;
    } else if (char === "'") {
      inQuote = true;
      quoted = true;
    } else if (char === ';') {
      endClause();
    } else if (char === ' ' || char === '\t') {
      endWord();
    } else {
      word += char;
    }
  }
  endClause();
  return clauses;
}

/** The units a measure of a form's layout is given in. */
const UNITS = ['CM', 'MM', 'IN', 'PT', 'TW', 'CH', 'LN'];

/** `words` as measures: each a number with the unit that follows it, where one does. */
function measuresOf(words) {
  const measures = [];
  for (let at = 0; at < words.length; at += 1) {
    const unit = words[at + 1];
    if (unit !== undefined && UNITS.includes(unit)) {
      measures.push(`${words[at]} ${unit}`);
      at += 1;
    } else {
      measures.push(words[at]);
    }
  }
  return measures;
}

/** `entry` without the fields that have no value. */
function given(entry) {
  const kept = {};
  for (const [field, value] of Object.entries(entry)) if (value !== undefined) kept[field] = value;
  return kept;
}

/**
 * A form's pages and windows, read from the control commands (`/:`) of its
 * lines: `windows`, each `{ name, type?, paragraph?, description? }`
 * (`WINDOW <name> TYPE …; PARAGRAPH …; TEXT '…'`; the window MAIN is of
 * type MAIN), and `pages`, each `{ name, next?, description?, windows }`
 * (`PAGE <name> NEXT …; TEXT '…'`), `windows` those the page places
 * (`PAGE <page> MAIN <n> <left> <top> <width> <height>`, `PAGE <page>
 * WINDOW <name> <left> <top> <width> <height>`), each `{ window, index?,
 * left, top, width, height }`. A definition given in several commands is
 * one entry. Nothing where the lines define none.
 */
function formLayout(lines) {
  const windows = new Map();
  const pages = new Map();
  const windowOf = (name) => {
    if (!windows.has(name)) windows.set(name, { name });
    return windows.get(name);
  };
  const pageOf = (name) => {
    if (!pages.has(name)) pages.set(name, { name, placed: [] });
    return pages.get(name);
  };
  for (const line of lines) {
    if (!line.startsWith('/:')) continue;
    const [first, ...rest] = clausesOf(line.slice(2));
    if (first === undefined || first.length < 2) continue;
    const [keyword, name, ...more] = first;
    const options = [more, ...rest].filter((clause) => clause.length > 0);
    if (keyword === 'WINDOW') {
      const defined = windowOf(name);
      for (const [option, value] of options) {
        if (value === undefined) continue;
        if (option === 'TYPE') defined.type = value;
        else if (option === 'PARAGRAPH') defined.paragraph = value;
        else if (option === 'TEXT') defined.description = value;
      }
    } else if (keyword === 'PAGE') {
      const page = pageOf(name);
      const [what, ...args] = more;
      if (what === 'MAIN' || what === 'WINDOW') {
        const [label, ...sizes] = args;
        const [left, top, width, height] = measuresOf(sizes);
        page.placed.push(given(what === 'MAIN' ? { window: 'MAIN', index: label, left, top, width, height } : { window: label, left, top, width, height }));
        continue;
      }
      for (const [option, value] of options) {
        if (value === undefined) continue;
        if (option === 'NEXT') page.next = value;
        else if (option === 'TEXT') page.description = value;
      }
    }
  }
  const main = windows.get('MAIN');
  if (main !== undefined && main.type === undefined) main.type = 'MAIN';
  const layout = {};
  if (pages.size > 0) layout.pages = [...pages.values()].map(({ placed, ...page }) => ({ ...page, windows: placed }));
  if (windows.size > 0) layout.windows = [...windows.values()];
  return layout;
}

// ---- the answer ------------------------------------------------------------------

/** What each route gave, in the order they gave it: `{ route, gave, texts }`. */
const byRoute = [];

/** Records that `route` gave `what` for `count` texts; nothing for none. */
function gave(route, what, count) {
  if (count > 0) byRoute.push({ route, gave: what, texts: count });
}

/** What was not read, said first: `{ what, texts?, why, how }`. */
const unread = [];

/** How the texts beyond those read are got: the call again, for fewer of them. */
const INCOMPLETE_HOW = 'the call again, for fewer texts (a narrower pattern or fewer keys)';

/** How an entry no closed route explains is got: every route open here was tried, and what each answered is in `why`. */
const TRIED_HOW = 'every route open here was tried: what each answered, in why, is what to change';

/** Each text asked for by its whole key that was not found: `{ object, name, id, language, why }`. */
const absent = [];

/** Each `what` not read of `texts`, grouped by why and how: one entry per reason. */
function unreadOf(what, texts) {
  const byWhy = new Map();
  for (const text of texts) {
    const key = `${text.why}\n${text.how ?? ''}`;
    byWhy.set(key, [...(byWhy.get(key) ?? []), text]);
  }
  for (const members of byWhy.values()) {
    const [first] = members;
    unread.push({ what, texts: members.map(named), why: first.why, how: first.how ?? TRIED_HOW });
  }
}

/** `ways` that open a route, joined: those given. */
const orWays = (...ways) => ways.filter((way) => way !== undefined).join(', or ');

/** Why the class read nothing for a text: the server allows no temporary objects. */
const NO_CLASS = 'the server allows no temporary objects';

/** Why no class runs where the system has no IF_OO_ADT_CLASSRUN: the route is not served there. */
const NO_CLASS_RUN = 'the system has no IF_OO_ADT_CLASSRUN (SEOCLASS), so no temporary class can run on it: the temporary-class route is not served here';

/** How a route the system does not serve is replaced: by the other routes. */
const NOT_SERVED_HOW = 'none on this system: the headers by the SQL read or RFC_READ_TABLE, the lines by RFC_READ_TEXT';

/** Why no class is created where the system's ADT has no handler for the content type the server's class creation sends: a defect of the server's class tools. */
const CLASS_TOOL_DEFECT = "the server's class creation sent a content type this system's ADT does not accept (ExceptionContentHandlerNotFound): a defect of the server's class tools on this release, so no temporary class is created";

/** How the temporary-class route is opened where the server's class tools are at fault. */
const CLASS_TOOL_HOW = "only a fix of the server's class tools for this release opens this route here (no option opens it)";

/** What is known of whether a temporary class can run: undefined until asked; then `{ runs: true }` or `{ why, how, toolDefect? }`. */
let classRun;

/**
 * Whether a temporary class can run here: the server allows temporary
 * objects, and the system has IF_OO_ADT_CLASSRUN, which the class
 * implements (read once, from SEOCLASS, by the table read; where no table
 * read serves SEOCLASS it is taken to run; only a create the system's ADT
 * has no handler for tells it after).
 */
async function classRuns() {
  if (!temporary.allowed) return false;
  if (classRun === undefined) {
    const read = await tableRows(
      { sql: "SELECT clsname FROM seoclass WHERE clsname = 'IF_OO_ADT_CLASSRUN'", table: 'SEOCLASS', fields: ['CLSNAME'], where: "CLSNAME = 'IF_OO_ADT_CLASSRUN'" },
      1,
      0,
      'the class-run interface (SEOCLASS)',
    );
    classRun = read.refused !== undefined || read.rows.length > 0 ? { runs: true } : { why: NO_CLASS_RUN, how: NOT_SERVED_HOW };
  }
  return classRun.runs === true;
}

/** Why no temporary class reads here, or undefined where one may. */
const classWhy = () => (temporary.allowed ? classRun?.why : NO_CLASS);

/** How the temporary-class route is opened: an option, or a fix of the server's class tools. */
const classHow = () => (temporary.allowed ? (classRun?.toolDefect === true ? CLASS_TOOL_HOW : undefined) : HOW.temporary);

/** The words of a class that ran and left a text it was asked for unread: a defect of the class. */
const CLASS_DEFECT = 'the temporary class ran and wrote nothing of it: a defect of the class';

// ---- the run ----------------------------------------------------------------

const WHAT = 'the text headers (STXH)';
const exact = keys.filter(whole);
// RFC_READ_TABLE takes a condition in lines of 72: a key whose literal is longer is left out of
// its read (the others are read), and goes where no table read gave the headers.
const fitting = keys.filter((key) => optionLines(conditionParts([key])[0]) !== undefined);
const headerRead = await tableRows(
  {
    sql: fitted((how) => `SELECT ${HEADER_COLUMNS} FROM stxh WHERE ${conditionParts(keys, how).join(' ')}`),
    table: 'STXH',
    fields: HEADER_COLUMNS.split(', ').map((column) => column.toUpperCase()),
    where: fitting.length === 0 ? undefined : conditionParts(fitting).join(' '),
  },
  keys.length,
  0,
  WHAT,
);
if (headerRead.refused !== undefined && !temporary.allowed && (!callable(READER) || exact.length === 0)) {
  const ways = [
    `the SQL read (${SQL_TOOL}: start the server with --enable-data-tools; ${headerRead.refused})`,
    `${READ_TABLE} over RFC where the server serves no SQL read (an RFC destination with it on the allow list)`,
    ...(exact.length === 0 ? [] : [`${READER} over RFC for a text named by its whole key (an RFC destination with it on the allow list)`]),
    'a temporary class (start the server with --allow-workaround)',
  ];
  throw lacking('the texts', ways);
}

/** The texts found, by key, each `{ object, name, id, language, header?, counted?, headerUnread?, lines?, linesUnread? }`. */
const found = new Map();
/** Why each text's lines were not read by the routes tried: by key. */
const notByRfc = new Map();
/** Keys of the texts READ_TEXT in a temporary class was asked for: none is asked twice. */
const byClassTried = new Set();
/** What became of the temporary class, where one was created. */
let helper = {};

/** Adds `rows` of STXH to the texts found, `route` the route that read them. */
function takeRows(rows, route) {
  let count = 0;
  for (const row of rows) {
    const text = textOfRow(row);
    const held = found.get(keyOf(text));
    if (!wanted(text) || (held !== undefined && held.headerUnread === undefined)) continue;
    // A whole key read by its lines before keeps them; its header and count are the row's.
    found.set(keyOf(text), held === undefined ? text : { ...held, header: text.header, counted: text.counted, headerUnread: undefined });
    count += 1;
  }
  gave(route, 'the headers (STXH)', count);
}

/** Each of `of` (whole keys) not found among the rows read: absent, `why` saying so. */
function absentOf(of, why) {
  for (const key of of) {
    if (!found.has(keyOf(key))) absent.push({ ...key, why });
  }
}

/** Adds what READ_TEXT in a class answered for `texts` (its `written` texts): lines, a missing text, or why not. */
function takeClassTexts(written) {
  let count = 0;
  for (const text of written) {
    const key = keyOf(text);
    const asked = found.get(key);
    if (asked === undefined || asked.lines !== undefined) continue;
    if (text.lines !== undefined) {
      found.set(key, { ...asked, lines: text.lines });
      count += 1;
    } else if (asked.headerUnread !== undefined && text.refused === REFUSALS[4]) {
      found.delete(key);
      absent.push({ object: asked.object, name: asked.name, id: asked.id, language: asked.language, why: REFUSALS[4] });
    } else {
      const said = `READ_TEXT in the temporary class: ${text.refused}`;
      notByRfc.set(key, notByRfc.has(key) ? `${notByRfc.get(key)}; ${said}` : said);
    }
  }
  gave('temporary-class', 'the lines (READ_TEXT)', count);
}

/** Runs one temporary class of `parts`: what it wrote, or `failed` with the words. */
async function runClass(parts) {
  const name = className('RST');
  const ran = await inClass(name, classSource(name, parts), 'Temporary: reads SAPscript texts');
  // A create the system's ADT has no handler for wrote nothing: the server's class tools sent what this release does not accept.
  const noCreation = ran.createRefused === true && ran.failure.includes('ExceptionContentHandlerNotFound');
  if (!noCreation) helper = ran.helper;
  if (ran.failed !== undefined) {
    // A create the system's ADT has no handler for is the class tools' defect: no other class is tried. Any other failure is the class's.
    if (noCreation) classRun = { why: `${CLASS_TOOL_DEFECT} (${ran.failure})`, how: CLASS_TOOL_HOW, toolDefect: true };
    return { failed: ran.failed };
  }
  try {
    return readOutput(ran.output);
  } catch (error) {
    return { failed: wordsOf(error) };
  }
}

// 1. The headers by the table read. A key it gave none of waits for the class; a whole key is
// read by its lines meanwhile.
/** The keys no table read gave the headers of, and why. */
let headerless = [];
let noHeader;
if (headerRead.refused === undefined) {
  if (headerRead.incomplete !== undefined) unread.push({ what: 'texts beyond those read', why: headerRead.incomplete, how: INCOMPLETE_HOW });
  takeRows(headerRead.rows, tableRoute());
  if (tableRoute() === 'rfc-table') {
    headerless = keys.filter((key) => !fitting.includes(key));
    noHeader = {
      why: `${WHAT}: its condition is longer than a line of ${READ_TABLE} (${OPTION_WIDTH} characters)`,
      how: `a pattern of fewer characters, or the SQL read on a release with the data preview (${HOW.sql})`,
    };
  }
  absentOf(
    exact.filter((key) => !headerless.includes(key)),
    headerRead.incomplete === undefined ? 'no such text' : `not found, but ${headerRead.incomplete}`,
  );
} else {
  headerless = keys;
  noHeader = { why: headerRead.refused, how: headerRead.how };
}
for (const key of headerless.filter(whole)) {
  if (!found.has(keyOf(key))) found.set(keyOf(key), { ...key, headerUnread: noHeader });
}

/** Answers empty each text STXH counts no line of: it has none, no route is asked. */
function settleEmpty() {
  for (const text of found.values()) {
    if (text.lines === undefined && text.counted === 0) text.lines = [];
  }
}

// 2. A text STXH counts no line of has none.
settleEmpty();

// 3. The lines: RFC_READ_TEXT for every text, where it can be called.
const lineless = () => [...found.values()].filter((text) => text.lines === undefined);
if (lineless().length > 0 && callable(READER)) {
  const pending = lineless();
  const read = await linesByRfc(pending);
  let count = 0;
  for (const text of pending) {
    const lines = read.lines?.get(keyOf(text));
    if (lines === undefined) {
      notByRfc.set(keyOf(text), read.failed ?? read.words.get(keyOf(text)));
    } else {
      found.set(keyOf(text), { ...text, lines });
      count += 1;
    }
  }
  gave('rfc', `the lines (${READER})`, count);
}

// 4. The temporary class, last, where the server allows one and the system can run it: the
// headers no table read gave (its own read of STXH), and with READ_TEXT the lines no route
// before read. One class for all of it.
const forClass = lineless().filter((text) => text.headerUnread === undefined);
const lined = [...found.values()].filter((text) => text.headerUnread !== undefined && text.lines !== undefined);
if ((headerless.length > 0 || forClass.length > 0) && (await classRuns())) {
  for (const text of forClass) byClassTried.add(keyOf(text));
  const written = await runClass({ listed: forClass, selectFor: headerless, linesOfRows: true, done: lined });
  if (written.failed === undefined) {
    if (headerless.length > 0) {
      takeRows(written.rows, 'temporary-class');
      for (const row of written.rows) {
        const text = textOfRow(row);
        if (text.counted !== 0 && found.get(keyOf(text))?.lines === undefined) byClassTried.add(keyOf(text));
      }
      // A whole key STXH lacks is absent.
      for (const key of headerless.filter(whole)) {
        if (found.get(keyOf(key))?.headerUnread !== undefined) {
          found.delete(keyOf(key));
          absent.push({ ...key, why: 'no such text' });
        }
      }
      settleEmpty();
      headerless = [];
    }
    takeClassTexts(written.texts);
    for (const key of byClassTried) {
      if (found.has(key) && found.get(key)?.lines === undefined && !written.texts.some((each) => keyOf(each) === key)) {
        notByRfc.set(key, notByRfc.has(key) ? `${notByRfc.get(key)}; ${CLASS_DEFECT}` : CLASS_DEFECT);
      }
    }
  } else if (classRun?.why === undefined) {
    // The class failed: the headers it was to read carry its words; the lines it was to read too.
    if (noHeader !== undefined) noHeader = { why: `${noHeader.why}; ${written.failed}`, how: noHeader.how };
    for (const text of found.values()) {
      if (text.headerUnread !== undefined) text.headerUnread = noHeader;
    }
    for (const text of forClass) {
      const key = keyOf(text);
      notByRfc.set(key, notByRfc.has(key) ? `${notByRfc.get(key)}; ${written.failed}` : written.failed);
    }
  }
}

/** Why a header was not read, and how to get it, the class's part included. */
const headerWhy = (why) => (classWhy() === undefined || why === undefined ? why : { why: `${why.why}; ${classWhy()}`, how: orWays(why.how, classHow()) || undefined });
if (headerless.length > 0) {
  // No route gave their headers: a pattern stays unread; a whole key keeps the lines read.
  unreadOf(
    'the texts a pattern or a missing language names',
    headerless.filter((key) => !whole(key)).map((key) => ({ ...key, ...headerWhy(noHeader) })),
  );
}

/** How the lines are got where no route read them: the routes closed here. */
const LINES_HOW = orWays(callable(READER) ? undefined : rfcHow(READER), classHow()) || undefined;

// What no route read.
const linesLeft = [];
for (const text of lineless()) {
  const before = notByRfc.get(keyOf(text));
  const closed = [...(callable(READER) ? [] : [rfcWhy(READER)]), ...(classWhy() === undefined ? [] : [classWhy()])].join('; ');
  const why = [before, closed].filter((part) => part !== undefined && part !== '').join('; ');
  if (text.headerUnread !== undefined) {
    // Neither its header nor its lines were read: it is said, not listed.
    found.delete(keyOf(text));
    linesLeft.push({ ...text, why: `${text.headerUnread.why}; ${why}`, how: orWays(text.headerUnread.how, LINES_HOW) || undefined, whole: true });
  } else {
    found.set(keyOf(text), { ...text, linesUnread: why });
    linesLeft.push({ ...text, why, ...(LINES_HOW === undefined ? {} : { how: LINES_HOW }) });
  }
}
unreadOf(
  'the lines',
  linesLeft.filter((text) => !text.whole),
);
unreadOf(
  'the text',
  linesLeft.filter((text) => text.whole),
);
unreadOf(
  'the title, creation and last change',
  [...found.values()].filter((text) => text.headerUnread !== undefined).map((text) => ({ ...text, ...headerWhy(text.headerUnread) })),
);

// Where no class can run, that is said first: the route not served here, or the server's class tools at fault.
if (classRun?.why !== undefined) unread.unshift({ what: 'the temporary-class route', why: classRun.why, how: classRun.how });

/** A text as the answer carries it: its key, its header, its lines or why they were not read. */
function answerOf(text) {
  const head = { object: text.object, name: text.name, id: text.id, language: text.language, ...(text.header ?? {}) };
  if (text.lines === undefined) return { ...head, lines_unread: text.linesUnread };
  return { ...head, ...(text.object === 'FORM' ? formLayout(text.lines) : {}), lines: text.lines };
}


const data = [...found.values()]
  .sort((first, second) => (keyOf(first) < keyOf(second) ? -1 : keyOf(first) > keyOf(second) ? 1 : 0))
  .map(answerOf);
const summary = {
  ...(unread.length > 0 ? { unread } : {}),
  texts: data.length,
  lines: data.reduce((sum, text) => sum + (text.lines?.length ?? 0), 0),
  ...(absent.length > 0 ? { absent } : {}),
  routes: [...new Set(byRoute.map((each) => each.route))],
  by_route: byRoute,
  ...helper,
};
return { summary, data };

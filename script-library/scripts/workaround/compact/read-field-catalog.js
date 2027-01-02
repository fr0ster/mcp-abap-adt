/**
 * @script read-field-catalog
 * @description Reads the field catalog of tables, structures and views — each field's offset,
 * domain, labels and fixed values beside its list facts —; returns { summary, data }, what was
 * not read said first in the summary.
 * @input {
 *   "type": "object",
 *   "description": "Reads the field catalog of tables, structures and database views: each field's position, offset, domain, check table, internal type and lengths, conversion exit, lowercase flag, labels and fixed values, added to the resolved field list of HandlerRead (part fields). Each object is read by the routes in this order, each only for what the ones before it did not give: the field list by HandlerRead (part fields), read for every object side by side; then the dictionary tables by the SQL read where the server serves it (--enable-data-tools): DD03L joined with DD04L, DD04T and DD03T in one read for every object (positions, domains, check tables, internal types and lengths, references, output lengths, conversion exits, lowercase flags, labels), and DD07L with DD07T in one more for the fixed values; then, for what is still unread — the offsets always, which no table holds —, DDIF_FIELDINFO_GET (ALL_TYPES and DO_NOT_WRITE: it writes nothing) over RFC where the run's RFC destination allows it (one call per object, and one per field for fixed values the SQL read did not give); else the same module inside one temporary helper class, only where the server allows temporary objects (--allow-workaround), for every object whose offsets are asked with offsets: true or whose catalog the SQL read did not give: created in the package and under the name the server gives (the server's prefix, RFD_ and 8 hex digits), run as the user, its result read from its console output, and deleted at the end, also when a step failed. Without language the labels are read in the logon language: the SQL read finds it by matching the field list's texts in DD04T. A route refused for one object or one kind of fact leaves the others read.",
 *   "properties": {
 *     "objects": {"type": "array", "items": {"type": "string"}, "description": "The tables, structures or database views."},
 *     "language": {"type": "string", "description": "The one-letter SAP language key of the labels and fixed value texts (default the logon language)."},
 *     "offsets": {"type": "boolean", "description": "true: read the offsets also where only a temporary helper class gives them (default false: then they are read over RFC, else said unread)."}
 *   },
 *   "required": ["objects"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: unread first, only where something was not read — each { object, what, why, how? }: what was not read of that object, why, and how to get it (the option or configuration that opens a route); then routes, those that gave something, and objects, each { name, kind?, description?, fields, top_level?, components?, having, routes } (fields the number of fields in data, of them top_level the object's own and components those of its substructures, where it has any; having the number of fields with a check_table, a conversion_exit, a reference and fixed_values, 0 where no field has one, a fact not read left out; routes the routes that gave it something: adt, sql, rfc, temporary-class) or { name, missing } for an object DDIF_FIELDINFO_GET raised NOT_FOUND for, or { name, not_read } for one no route read, with the evidence it has; and class_name, deleted and delete_failed? where a helper class was created: deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name. data: per object found, { name, object_type?, description?, fields, includes? }, each field { name, key?, data_element?, type?, length?, decimals?, text?, level?, position?, offset?, domain?, check_table?, internal_type?, internal_length?, output_length?, reference?, conversion_exit?, lowercase?, labels?, fixed_values? } in the list's order, a component of a substructure right after it, named PARENT-COMPONENT with its level; labels { short?, medium?, long?, heading? }; fixed values each { low, high?, text? }. A fact is absent where its object's unread names it, or where the dictionary holds none for the field.",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "array"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads the dictionary facts of each component of tables, structures and views: offsets, domains, check tables, labels and fixed values.
 * @calls HandlerRead
 * @calls [HandlerGetData]
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @rfc [DDIF_FIELDINFO_GET]
 * @route adt+sql: tool HandlerRead, tool HandlerGetData; when the components with their positions, domains, check tables, internal types and lengths, conversion exits, labels and fixed values
 * @route adt+rfc: tool HandlerRead, rfc DDIF_FIELDINFO_GET; when the offsets, and what the SQL read leaves open
 * @route adt+temporary-class: tool HandlerRead, temporary-class; when the offsets asked with offsets: true, and a catalog the routes before it leave open
 * @tables DD03L, DD03T, DD04L, DD04T, DD07L, DD07T
 * @kind onprem
 * @set compact
 * @group workaround
 */

// ---- the tools of this set ---------------------------------------------------

/** The tools this script calls, by what it does with them: the one place core and compact differ. */
const TOOLS = {
  fields: (name) => ['HandlerRead', { object_type: 'TABLE', object_name: name, part: 'fields' }],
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

// ---- the request ---------------------------------------------------------------

/** Whether `text` holds only upper-case letters, digits, `_` and `/`, and is not empty. */
function plainName(text) {
  if (text === '' || text.length > 30) return false;
  for (const character of text) {
    const letter = character >= 'A' && character <= 'Z';
    const digit = character >= '0' && character <= '9';
    if (!letter && !digit && character !== '_' && character !== '/') return false;
  }
  return true;
}

const names = [];
for (const [at, each] of (args.objects ?? []).entries()) {
  const name = String(each ?? '').trim().toUpperCase();
  if (!plainName(name)) throw new Error(`objects[${at}] must be a table, structure or view name: letters, digits, _ and /`);
  if (!names.includes(name)) names.push(name);
}
if (names.length === 0) throw new Error('objects must name a table, structure or view, at least one');
let language = '';
if (args.language !== undefined) {
  language = String(args.language).trim().toUpperCase();
  if (language.length !== 1 || language === "'" || language < ' ') throw new Error('language must be a one-letter SAP language key (E, D, …)');
}

/** Whether the offsets are worth a temporary class: only where the caller says so. */
const offsetsAsked = args.offsets === true;

/** Where and under which name a temporary helper class may be created: the server's rule (`mcp.temporaryObjects`). */
const temporary = mcp.temporaryObjects;

/** The module that reads the catalog, over RFC or inside the helper class. */
const MODULE = 'DDIF_FIELDINFO_GET';

/** The internal types that hold characters: two bytes each. */
const CHARACTER_TYPES = ['C', 'N', 'D', 'T'];

/**
 * The internal length in bytes, of a DD03L row. DD03L keeps it in characters
 * for a table last activated before Unicode (measured on premise, 2026-12-31:
 * 9 of 1063 fields), so a character field's comes from its length.
 */
function bytesOf(row) {
  const stored = cell(row, 'INTLEN');
  return CHARACTER_TYPES.includes(cell(row, 'INTTYPE')) ? String(numberOf(cell(row, 'LENG')) * 2) : stored;
}

/** Whether the module can be called over RFC here: an RFC destination whose allow list holds it. */
const overRfc = mcp.rfc.connected && mcp.rfc.modules.includes(MODULE);

const parallel = mcp.parallelCalls;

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

// ---- the SQL read ----------------------------------------------------------------

/** The largest row count SAP's SQL read accepts. */
const MOST_ROWS = 2147483646;

/** What an SQL read answered: its rows and the count SAP gave, or, where it answered no table, the words of the refusal. */
function tableOf(answer) {
  const text = textOf(answer);
  const refused = (words) => ({ refused: oneLine(words) });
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
 * rows and, when SAP counts more than came, reads once more for all of them.
 * What came is kept: a later read that is refused or brings fewer rows takes
 * nothing away. Where no read shows the rows are all there are,
 * `incomplete` says so, `what` naming what was read.
 */
async function sqlRows(statement, expected, key, what) {
  let rows = Math.min(Math.max(1, expected), MOST_ROWS);
  let highest;
  let best;
  for (;;) {
    const [tool, input] = TOOLS.sql(statement, rows);
    const table = tableOf(await mcp.call(tool, input, { session: key }));
    if (table.refused !== undefined && best === undefined) return { refused: table.refused };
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

/** `text` as a literal of ABAP and of its SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** The objects as an SQL list. */
const objectList = `( ${names.map(literal).join(', ')} )`;

// ---- the facts of a field ---------------------------------------------------------

/** A NUMC fact as a number. */
function numberOf(text) {
  return Number(String(text ?? '').trim() || '0');
}

/** The labels of a field from its texts, each left out when empty; undefined when none. */
function labelsOf(short, medium, long, heading) {
  const labels = {};
  for (const [name, text] of [['short', short], ['medium', medium], ['long', long], ['heading', heading]]) {
    const label = String(text ?? '').trimEnd();
    if (label !== '') labels[name] = label;
  }
  return Object.keys(labels).length === 0 ? undefined : labels;
}

/**
 * The catalog facts of a field, as the answer names them, from the
 * dictionary's own names (`position`, `offset`, `domname`, …): a fact SAP
 * leaves empty is left out. `own` adds the list facts too, for a field no
 * field list named.
 */
function factsOf(raw, own) {
  const text = (name) => String(raw[name] ?? '').trim();
  const facts = {};
  if (own) {
    if (text('keyflag') === 'X') facts.key = true;
    if (text('rollname') !== '') facts.data_element = text('rollname');
    if (text('datatype') !== '') facts.type = text('datatype').toLowerCase();
    if (numberOf(text('leng')) > 0) facts.length = numberOf(text('leng'));
    if (numberOf(text('decimals')) > 0) facts.decimals = numberOf(text('decimals'));
    if (text('fieldtext') !== '') facts.text = String(raw.fieldtext).trimEnd();
  }
  if (text('position') !== '') facts.position = numberOf(text('position'));
  if (raw.offset !== undefined && text('offset') !== '') facts.offset = numberOf(text('offset'));
  if (text('domname') !== '') facts.domain = text('domname');
  if (text('checktable') !== '') facts.check_table = text('checktable');
  // A substructure's internal type and length are DDIF_FIELDINFO_GET's (DD03L leaves them empty).
  if (text('inttype') !== '') {
    facts.internal_type = text('inttype');
    facts.internal_length = numberOf(text('intlen'));
  }
  if (text('outputlen') !== '') facts.output_length = numberOf(text('outputlen'));
  if (text('reftable') !== '') facts.reference = text('reffield') === '' ? text('reftable') : `${text('reftable')}-${text('reffield')}`;
  if (text('convexit') !== '') facts.conversion_exit = text('convexit');
  if (text('lowercase') === 'X') facts.lowercase = true;
  const labels = labelsOf(raw.scrtext_s, raw.scrtext_m, raw.scrtext_l, raw.reptext);
  if (labels !== undefined) facts.labels = labels;
  return facts;
}

// ---- route 1: the field lists (ADT) -----------------------------------------------

/** Each object's field list, or why it was not read: one read per object, side by side. */
async function fieldLists() {
  const lists = new Array(names.length);
  let next = 0;
  const lane = async (key) => {
    while (next < names.length) {
      const at = next;
      next += 1;
      try {
        lists[at] = { list: await call(TOOLS.fields(names[at]), key) };
      } catch (error) {
        lists[at] = { failed: wordsOf(error) };
      }
    }
  };
  const running = [];
  for (let key = 0; key < Math.min(parallel, names.length); key += 1) running.push(lane(key));
  await Promise.all(running);
  return lists;
}

// ---- route 2: the dictionary tables (SQL) -------------------------------------------

/**
 * The logon language, as the SQL read finds it: the one language in which
 * DD04T holds the texts the field lists show for their first data elements
 * (the lists are read in the logon language). Undefined, with why, where no
 * list shows a text or not exactly one language holds them all.
 */
async function logonLanguage(lists) {
  const pairs = [];
  for (const { list } of lists) {
    for (const field of list?.fields ?? []) {
      const element = String(field.data_element ?? '');
      const text = String(field.text ?? '');
      if (element === '' || text === '' || !plainName(element) || pairs.some((pair) => pair.element === element)) continue;
      if (pairs.length < 3) pairs.push({ element, text });
    }
  }
  if (pairs.length === 0) return { why: 'no field list shows a data element with its text, from which the logon language is told' };
  // The texts are compared here, not in the statement: SAP refuses a longer statement with texts of several words in it (measured, 2026-12-31).
  const elements = pairs.map((pair) => literal(pair.element)).join(', ');
  const read = await sqlRows(`SELECT rollname, ddlanguage, ddtext FROM dd04t WHERE as4local = 'A' AND rollname IN ( ${elements} )`, pairs.length * 40, 0, 'the logon language (DD04T)');
  if (read.refused !== undefined) return { refused: read.refused };
  const languages = new Map();
  for (const row of read.rows) {
    const element = cell(row, 'ROLLNAME');
    const text = cell(row, 'DDTEXT');
    if (!pairs.some((pair) => pair.element === element && pair.text.trimEnd() === text)) continue;
    const key = cell(row, 'DDLANGUAGE');
    const found = languages.get(key) ?? new Set();
    found.add(element);
    languages.set(key, found);
  }
  const matching = [...languages.entries()].filter(([, found]) => found.size === pairs.length).map(([key]) => key);
  if (matching.length === 1) return { language: matching[0] };
  return { why: matching.length === 0 ? 'DD04T holds the field list texts in no one language' : `the field list texts are in DD04T in several languages (${matching.join(', ')})` };
}

/**
 * Each object's fields from DD03L, with the data element's facts (DD04L),
 * its labels (DD04T) and a field's own text (DD03T) joined in one read for
 * every object; without `labelLanguage` no text is read. A field of a
 * substructure is named PARENT-COMPONENT, as DDIF_FIELDINFO_GET names it.
 */
async function dictionaryFields(labelLanguage, expected) {
  const texts = labelLanguage === undefined ? [] : [
    't~ddtext AS eltext', 't~scrtext_s', 't~scrtext_m', 't~scrtext_l', 't~reptext', 'x~ddtext AS fieldtext',
  ];
  const joins = labelLanguage === undefined ? [] : [
    `LEFT OUTER JOIN dd04t AS t ON t~rollname = f~rollname AND t~as4local = 'A' AND t~ddlanguage = ${literal(labelLanguage)}`,
    `LEFT OUTER JOIN dd03t AS x ON x~tabname = f~tabname AND x~fieldname = f~fieldname AND x~as4local = 'A' AND x~ddlanguage = ${literal(labelLanguage)}`,
  ];
  const statement = [
    'SELECT f~tabname, f~fieldname, f~position, f~keyflag, f~rollname, f~domname, f~checktable, f~inttype, f~intlen,',
    'f~reftable, f~reffield, f~datatype, f~leng, f~decimals, f~depth, f~comptype,',
    ['e~outputlen, e~convexit, e~lowercase', ...texts].join(', '),
    'FROM dd03l AS f',
    "LEFT OUTER JOIN dd04l AS e ON e~rollname = f~rollname AND e~as4local = 'A'",
    ...joins,
    `WHERE f~tabname IN ${objectList} AND f~as4local = 'A' AND f~fieldname NOT LIKE '.%'`,
  ].join(' ');
  const read = await sqlRows(statement, expected, 0, 'the fields (DD03L)');
  if (read.refused !== undefined) return { refused: read.refused };
  const byObject = new Map(names.map((name) => [name, []]));
  for (const row of read.rows) byObject.get(cell(row, 'TABNAME'))?.push(row);
  const fields = new Map();
  for (const [name, rows] of byObject) {
    rows.sort((first, second) => numberOf(cell(first, 'POSITION')) - numberOf(cell(second, 'POSITION')));
    // The name of the substructure open at each level: a component is named after it.
    const open = [];
    const own = [];
    for (const row of rows) {
      const level = numberOf(cell(row, 'DEPTH'));
      const fieldname = cell(row, 'FIELDNAME');
      const lfieldname = level === 0 || open[level - 1] === undefined ? fieldname : `${open[level - 1]}-${fieldname}`;
      open[level] = lfieldname;
      open.length = level + 1;
      const raw = {
        position: cell(row, 'POSITION'), keyflag: cell(row, 'KEYFLAG'), rollname: cell(row, 'ROLLNAME'), domname: cell(row, 'DOMNAME'),
        checktable: cell(row, 'CHECKTABLE'), inttype: cell(row, 'INTTYPE'), intlen: bytesOf(row), reftable: cell(row, 'REFTABLE'),
        reffield: cell(row, 'REFFIELD'), datatype: cell(row, 'DATATYPE'), leng: cell(row, 'LENG'), decimals: cell(row, 'DECIMALS'),
        outputlen: cell(row, 'OUTPUTLEN'), convexit: cell(row, 'CONVEXIT'), lowercase: cell(row, 'LOWERCASE'),
        scrtext_s: cell(row, 'SCRTEXT_S'), scrtext_m: cell(row, 'SCRTEXT_M'), scrtext_l: cell(row, 'SCRTEXT_L'), reptext: cell(row, 'REPTEXT'),
        fieldtext: cell(row, 'ELTEXT') !== '' ? cell(row, 'ELTEXT') : cell(row, 'FIELDTEXT'),
      };
      own.push({ name: lfieldname, level, raw });
    }
    fields.set(name, own);
  }
  return { fields, ...(read.incomplete === undefined ? {} : { incomplete: read.incomplete }) };
}

/**
 * The fixed values of every domain of the objects' fields (DD07L, with its
 * texts from DD07T in `textLanguage`; without it, values only), in one
 * read: by domain, in their order.
 */
async function dictionaryValues(textLanguage) {
  const text = textLanguage === undefined ? '' : ', d~ddtext';
  const join = textLanguage === undefined ? '' : ` LEFT OUTER JOIN dd07t AS d ON d~domname = l~domname AND d~valpos = l~valpos AND d~as4local = 'A' AND d~as4vers = l~as4vers AND d~ddlanguage = ${literal(textLanguage)}`;
  const statement = `SELECT DISTINCT l~domname, l~valpos, l~domvalue_l, l~domvalue_h${text} FROM dd03l AS f INNER JOIN dd07l AS l ON l~domname = f~domname AND l~as4local = 'A'${join} WHERE f~tabname IN ${objectList} AND f~as4local = 'A'`;
  const read = await sqlRows(statement, 100, parallel > 1 ? 1 : 0, 'the fixed values (DD07L)');
  if (read.refused !== undefined) return { refused: read.refused };
  const byDomain = new Map();
  for (const row of read.rows) {
    const domain = cell(row, 'DOMNAME');
    const values = byDomain.get(domain) ?? [];
    const value = { low: cell(row, 'DOMVALUE_L') };
    if (cell(row, 'DOMVALUE_H') !== '') value.high = cell(row, 'DOMVALUE_H');
    if (textLanguage !== undefined) value.text = cell(row, 'DDTEXT');
    values.push({ position: numberOf(cell(row, 'VALPOS')), value });
    byDomain.set(domain, values);
  }
  const values = new Map();
  for (const [domain, listed] of byDomain) values.set(domain, listed.sort((first, second) => first.position - second.position).map((each) => each.value));
  return { values, ...(read.incomplete === undefined ? {} : { incomplete: read.incomplete }) };
}

// ---- route 3: DDIF_FIELDINFO_GET over RFC ------------------------------------------------

/** The DFIES facts a catalog row carries, by their names in DFIES. */
const DFIES = ['lfieldname', 'position', 'offset', 'domname', 'checktable', 'inttype', 'intlen', 'outputlen', 'datatype', 'leng', 'decimals', 'reftable', 'reffield', 'convexit', 'lowercase', 'keyflag', 'rollname', 'valexi', 'fieldtext', 'scrtext_s', 'scrtext_m', 'scrtext_l', 'reptext'];

/** A DFIES row as RFC answers it, by the lower-case names the catalog uses. */
function dfiesOf(row) {
  const raw = {};
  for (const name of DFIES) raw[name] = String(row?.[name.toUpperCase()] ?? '');
  return raw;
}

/** Why an RFC call failed, in words. */
function rfcWords(error) {
  const key = error?.key === undefined ? '' : ` (${error.key})`;
  return `${MODULE} over RFC failed${key}: ${wordsOf(error)}`;
}

/**
 * One object's catalog over RFC: its DFIES rows, and, with `values`, each
 * field's fixed values read by one call for that field; a field whose call
 * failed keeps why.
 */
async function catalogByRfc(name, values) {
  const base = { TABNAME: name, ALL_TYPES: 'X', DO_NOT_WRITE: 'X', ...(language === '' ? {} : { LANGU: language }) };
  const outputs = await mcp.rfcCall(MODULE, base);
  const rows = (outputs.DFIES_TAB ?? []).map(dfiesOf);
  if (values) {
    for (const row of rows) {
      if (row.valexi.trim() !== 'X') continue;
      try {
        const field = await mcp.rfcCall(MODULE, { ...base, LFIELDNAME: row.lfieldname.trim() });
        row.values = (field.FIXED_VALUES ?? []).map((value) => fixedValue(value.LOW, value.HIGH, value.DDTEXT));
      } catch (error) {
        row.values_unread = rfcWords(error);
      }
    }
  }
  return rows;
}

/** A fixed value as the answer names it. */
function fixedValue(low, high, text) {
  const value = { low: String(low ?? '').trimEnd() };
  if (String(high ?? '').trim() !== '') value.high = String(high).trimEnd();
  if (String(text ?? '').trimEnd() !== '') value.text = String(text).trimEnd();
  return value;
}

// ---- route 4: the temporary helper class -----------------------------------------------

/** A helper class name that says what it is, unlikely to meet another's: 8 hex digits. */
function helperName(kind) {
  let suffix = '';
  for (let at = 0; at < 8; at += 1) suffix += '0123456789ABCDEF'[Math.floor(Math.random() * 16)];
  return `${temporary.prefix}${kind}_${suffix}`;
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RFD:';

/** The DFIES facts a field line carries after its name, in order; the texts follow on lines of their own. */
const LINE_FACTS = DFIES.slice(1, DFIES.indexOf('fieldtext'));

/** A field's texts, each on its own line after the field. */
const TEXT_LINES = { T: 'fieldtext', S: 'scrtext_s', M: 'scrtext_m', L: 'scrtext_l', H: 'reptext' };

/**
 * The helper class: for each object `wanted[i]` (`O<i>`) DDIF_FIELDINFO_GET
 * with ALL_TYPES and DO_NOT_WRITE (`C<subrc>`), then each field
 * (`F<lfieldname>;<facts>`), its texts (`T`, `S`, `M`, `L`, `H`) and, for an
 * object whose fixed values are wanted, each value of a field read for that
 * field alone: `V<low>`, `W<high>`, `X<text>` (or `N<subrc>`).
 */
function helperSource(className, wanted) {
  const lower = className.toLowerCase();
  const reads = wanted.flatMap((each, index) => [
    `    out->write( |${MARK}O${index}| ).`,
    `    catalog_of( object = ${literal(each.name)} with_values = ${each.values ? 'abap_true' : 'abap_false'} out = out ).`,
  ]);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    '  PRIVATE SECTION.',
    '    METHODS catalog_of IMPORTING object TYPE ddobjname with_values TYPE abap_bool',
    '      out TYPE REF TO if_oo_adt_classrun_out.',
    `    DATA language TYPE sy-langu VALUE ${literal(language)}.`,
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    '    IF language IS INITIAL.',
    '      language = sy-langu.',
    '    ENDIF.',
    ...reads,
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    '',
    '  METHOD catalog_of.',
    '    DATA fields TYPE STANDARD TABLE OF dfies WITH DEFAULT KEY.',
    '    DATA field TYPE dfies.',
    '    DATA single TYPE dfies.',
    '    DATA fixed TYPE STANDARD TABLE OF ddfixvalue WITH DEFAULT KEY.',
    '    DATA value TYPE ddfixvalue.',
    "    CALL FUNCTION 'DDIF_FIELDINFO_GET'",
    "      EXPORTING tabname = object langu = language all_types = 'X' do_not_write = 'X'",
    '      TABLES dfies_tab = fields',
    '      EXCEPTIONS not_found = 1 internal_error = 2 OTHERS = 3.',
    `    out->write( |${MARK}C{ sy-subrc }| ).`,
    '    IF sy-subrc <> 0.',
    '      RETURN.',
    '    ENDIF.',
    '    LOOP AT fields INTO field.',
    // The facts in pieces joined with &&, so no source line grows long.
    `      out->write( |${MARK}F{ field-lfieldname }|`,
    ...LINE_FACTS.map((fact, at) => `        && |;{ field-${fact} }|${at === LINE_FACTS.length - 1 ? ' ).' : ''}`),
    ...Object.entries(TEXT_LINES).map(([mark, text]) => `      out->write( |${MARK}${mark}{ field-${text} }| ).`),
    "      IF with_values = abap_true AND field-valexi = 'X'.",
    '        CLEAR: fixed, single.',
    "        CALL FUNCTION 'DDIF_FIELDINFO_GET'",
    '          EXPORTING tabname = object lfieldname = field-lfieldname langu = language',
    "            all_types = 'X' do_not_write = 'X'",
    '          IMPORTING dfies_wa = single',
    '          TABLES fixed_values = fixed',
    '          EXCEPTIONS not_found = 1 internal_error = 2 OTHERS = 3.',
    '        IF sy-subrc <> 0.',
    `          out->write( |${MARK}N{ sy-subrc }| ).`,
    '        ENDIF.',
    '        LOOP AT fixed INTO value.',
    `          out->write( |${MARK}V{ value-low }| ).`,
    `          out->write( |${MARK}W{ value-high }| ).`,
    `          out->write( |${MARK}X{ value-ddtext }| ).`,
    '        ENDLOOP.',
    '      ENDIF.',
    '    ENDLOOP.',
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** DDIF_FIELDINFO_GET's exceptions, by sy-subrc, in its own words. */
const EXCEPTIONS = { 1: 'NOT_FOUND', 2: 'INTERNAL_ERROR', 3: 'OTHERS' };

/** Why DDIF_FIELDINFO_GET refused inside the helper class, from its sy-subrc. */
function classWords(subrc) {
  const exception = EXCEPTIONS[Number(subrc)];
  return `${MODULE} in the helper class raised ${exception ?? `sy-subrc ${subrc}`}`;
}

/** Per wanted object: its DFIES rows, or the sy-subrc that refused it; no end mark is an error. */
function readOutput(output, count) {
  const catalogs = Array.from({ length: count }, () => ({ rows: [] }));
  let catalog;
  let row;
  let value;
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    const kind = rest.slice(0, 1);
    const text = rest.slice(1);
    if (rest.startsWith('END')) {
      ended = true;
    } else if (kind === 'O') {
      catalog = catalogs[Number(text)];
      if (catalog !== undefined) catalog.seen = true;
      row = undefined;
    } else if (kind === 'C' && catalog !== undefined) {
      if (text.trim() !== '0') catalog.subrc = text.trim();
    } else if (kind === 'F' && catalog !== undefined) {
      const facts = text.split(';');
      row = { lfieldname: facts[0] ?? '' };
      for (const [index, fact] of LINE_FACTS.entries()) row[fact] = facts[index + 1] ?? '';
      catalog.rows.push(row);
    } else if (TEXT_LINES[kind] !== undefined && row !== undefined) {
      row[TEXT_LINES[kind]] = text;
    } else if (kind === 'N' && row !== undefined) {
      row.values_unread = classWords(text.trim());
    } else if (kind === 'V' && row !== undefined) {
      value = { low: text };
      row.values = row.values ?? [];
      row.values.push(value);
    } else if (kind === 'W' && value !== undefined) {
      value.high = text;
    } else if (kind === 'X' && value !== undefined) {
      value.text = text;
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  for (const each of catalogs) {
    for (const field of each.rows) {
      if (field.values !== undefined) field.values = field.values.map((one) => fixedValue(one.low, one.high, one.text));
    }
  }
  return catalogs;
}

/**
 * Creates the helper class for `wanted`, activates and runs it, and reads
 * its output; deletes the class at the end, also when a step failed. It
 * answers the catalogs, or `failed` with why (saying whether the class was
 * deleted), and the facts of the class.
 */
async function catalogsInClass(wanted) {
  const className = helperName('RFD');
  let created = false;
  let createFailed = false;
  let failure;
  let catalogs;
  try {
    try {
      await call(TOOLS.create(className, temporary.package, 'Temporary: reads a field catalog'));
    } catch (error) {
      // A create may have written the class and still answered an error: the delete below is tried all the same.
      createFailed = true;
      throw error;
    }
    created = true;
    await TOOLS.write(className, helperSource(className, wanted));
    await call(TOOLS.activate(className));
    const ran = await call(TOOLS.run(className));
    catalogs = readOutput(String(ran.output ?? ''), wanted.length);
  } catch (error) {
    failure = error;
  }
  // The class goes, whatever happened above.
  let deleteFailure;
  if (created || createFailed) {
    try {
      await call(TOOLS.remove(className));
    } catch (error) {
      deleteFailure = error;
    }
  }
  // After a failed create, a failed delete most likely means the create left nothing; it is said as it is.
  const deleteWords = deleteFailure === undefined ? undefined : created ? wordsOf(deleteFailure) : `after the failed create: ${wordsOf(deleteFailure)}`;
  const helper = created || createFailed ? { class_name: className, ...(deleteWords === undefined ? { deleted: true } : { deleted: false, delete_failed: deleteWords }) } : {};
  if (failure !== undefined) {
    const left = deleteWords === undefined ? `; the helper class ${className} was deleted` : `; the helper class ${className} could not be deleted: ${deleteWords}`;
    return { failed: `the helper class failed: ${wordsOf(failure)}${left}`, helper };
  }
  return { catalogs, helper };
}

// ---- the run ---------------------------------------------------------------------

/** How each later route is opened, as an unread fact says it. */
const HOW = {
  sql: `start the server with --enable-data-tools (and, where restrictions.allowed-tables is set, allow DD03L, DD03T, DD04L, DD04T, DD07L and DD07T)`,
  rfc: `an RFC destination (--connection-type=rfc) whose rfc.allow lists ${MODULE}`,
  temporary: 'start the server with --allow-workaround',
  ask: 'run it with offsets: true, which creates one temporary helper class and deletes it',
};

/** Why the RFC route is not there, in words. */
const noRfc = !mcp.rfc.connected ? `${MODULE} over RFC: the run's connection is no RFC one` : `${MODULE} over RFC: rfc.allow does not list it`;

/** Why the class route is not there, in words. */
const noClass = 'a temporary helper class: the server allows no temporary objects';

/** Why no class was made where the server allows one, in words. */
const notAsked = 'a temporary helper class: made for them only with offsets: true';

const lists = await fieldLists();
const objects = names.map((name, at) => ({ name, ...lists[at], routes: lists[at].list === undefined ? [] : ['adt'], unread: [] }));

// Route 2: the dictionary tables.
let labelLanguage = language === '' ? undefined : language;
let languageWhy;
let sql = {};
let values = {};
if (labelLanguage === undefined) {
  const found = await logonLanguage(lists);
  if (found.refused !== undefined) sql = { refused: found.refused };
  else if (found.language !== undefined) labelLanguage = found.language;
  else languageWhy = found.why;
}
if (sql.refused === undefined) {
  const expected = objects.reduce((sum, object) => sum + (object.list?.fields?.length ?? 0), 0) + 100;
  [sql, values] = await Promise.all([dictionaryFields(labelLanguage, expected), dictionaryValues(labelLanguage)]);
}
const sqlWhy = sql.refused === undefined ? undefined : `${SQL_TOOL}: ${sql.refused}`;
const valuesWhy = sqlWhy ?? (values.refused === undefined ? undefined : `${SQL_TOOL}: ${values.refused}`);

for (const object of objects) {
  const fields = sql.fields?.get(object.name) ?? [];
  object.dictionary = fields;
  if (fields.length > 0) object.routes.push('sql');
  object.exists = object.list !== undefined || fields.length > 0;
  // What still needs DDIF_FIELDINFO_GET: the offsets always; the catalog where the tables gave none; labels without a language; fixed values without DD07L.
  object.needs = {
    offsets: true,
    catalog: fields.length === 0,
    labels: fields.length > 0 && labelLanguage === undefined,
    // DDIF_FIELDINFO_GET's fixed values, with their texts in the logon language, where the tables gave none or no texts.
    values: fields.length === 0 || values.values === undefined || labelLanguage === undefined,
  };
  if (sql.incomplete !== undefined && fields.length > 0) object.unread.push({ what: 'part of the dictionary facts', why: sql.incomplete });
  if (values.incomplete !== undefined) object.unread.push({ what: 'part of the fixed values', why: values.incomplete });
}

// Route 3: DDIF_FIELDINFO_GET over RFC, one object after the other. Every object goes on, one the earlier routes found nothing of too: only the module's NOT_FOUND proves it is not there.
const later = objects;
for (const object of later) {
  if (!overRfc) {
    object.laterWhy = [noRfc];
    continue;
  }
  try {
    object.dfies = await catalogByRfc(object.name, object.needs.values);
    object.routes.push('rfc');
  } catch (error) {
    object.laterWhy = [rfcWords(error)];
    if (error?.key === 'NOT_FOUND') object.notFound = true;
  }
}

// Route 4: one helper class for every object still lacking.
let helper = {};
// An object no earlier route found and DDIF_FIELDINFO_GET over RFC raised NOT_FOUND for is proven absent: the class would answer the same.
const lacking = later.filter((object) => object.dfies === undefined && !(object.notFound && !object.exists));
// The class is made for the offsets only where they are asked; else for what the tables could not say of an object: its catalog, its labels or its fixed values.
const byClass = temporary.allowed
  ? lacking.filter((object) => offsetsAsked || sqlWhy !== undefined || (object.exists && (object.needs.catalog || object.needs.labels || object.needs.values)))
  : [];
for (const object of lacking) {
  if (byClass.includes(object)) continue;
  object.laterWhy.push(temporary.allowed ? notAsked : noClass);
  object.askable = temporary.allowed;
}
if (byClass.length > 0) {
  const ran = await catalogsInClass(byClass.map((object) => ({ name: object.name, values: object.needs.values })));
  helper = ran.helper;
  for (const [at, object] of byClass.entries()) {
    const catalog = ran.catalogs?.[at];
    if (catalog === undefined) object.laterWhy.push(ran.failed);
    else if (catalog.seen !== true) object.laterWhy.push(`${MODULE} in the helper class: its output names nothing of it`);
    else if (catalog.subrc !== undefined) {
      object.laterWhy.push(classWords(catalog.subrc));
      if (EXCEPTIONS[Number(catalog.subrc)] === 'NOT_FOUND') object.notFound = true;
    }
    else {
      object.dfies = catalog.rows;
      object.routes.push('temporary-class');
    }
  }
}

/** How the later routes are opened for `object`, for what only they give: those not there. */
function laterHow(object) {
  const ways = [];
  if (!overRfc) ways.push(HOW.rfc);
  if (!temporary.allowed) ways.push(HOW.temporary);
  if (object.askable) ways.push(HOW.ask);
  return ways.length === 0 ? undefined : ways.join(', or ');
}

/** One unread fact of an object. */
function gap(what, why, how) {
  return { what, why, ...(how === undefined ? {} : { how }) };
}

/**
 * One object's field catalog: the list's fields in order, a field only a
 * later route names (a component of a substructure) right after the field
 * before it, each with the dictionary's facts, and DDIF_FIELDINFO_GET's for
 * what the tables did not give.
 */
function catalogOf(object) {
  const byName = new Map();
  const order = [];
  /** The field `name`, made after `previous` where no route named it before. */
  const take = (name, previous) => {
    if (!byName.has(name)) {
      byName.set(name, { name });
      const at = previous === undefined ? -1 : order.indexOf(previous);
      if (at === -1) order.push(name);
      else order.splice(at + 1, 0, name);
    }
    return byName.get(name);
  };
  for (const listed of object.list?.fields ?? []) Object.assign(take(String(listed.name ?? '').toUpperCase()), listed);
  let previous;
  for (const field of object.dictionary) {
    const known = byName.has(field.name);
    const row = take(field.name, previous);
    const facts = factsOf(field.raw, !known);
    if (field.level > 0) facts.level = field.level;
    const listed = facts.domain === undefined ? undefined : values.values?.get(facts.domain);
    if (listed !== undefined && listed.length > 0) facts.fixed_values = listed;
    Object.assign(row, facts);
    previous = field.name;
  }
  // DDIF_FIELDINFO_GET's facts: what no earlier route gave, and its fixed values where it was asked for them.
  previous = undefined;
  for (const raw of object.dfies ?? []) {
    const name = raw.lfieldname.trim();
    const known = byName.has(name);
    const row = take(name, previous);
    for (const [key, value] of Object.entries(factsOf(raw, !known))) {
      if (row[key] === undefined) row[key] = value;
    }
    if (!known && name.includes('-')) row.level = name.split('-').length - 1;
    if (object.needs.values && raw.values !== undefined && raw.values.length > 0) row.fixed_values = raw.values;
    if (object.needs.values && raw.values_unread !== undefined) object.unread.push(gap(`the fixed values of ${name}`, raw.values_unread));
    previous = name;
  }
  return order.map((name) => byName.get(name));
}

/**
 * How many fields hold each fact that a field may lack, 0 said too: a fact
 * absent from every field was read and is held by none. A fact not read, or
 * read in part, is left out: the object's unread names it.
 */
function havingOf(object, fields) {
  const having = {};
  const ddif = object.dfies !== undefined;
  const count = (fact) => fields.filter((field) => field[fact] !== undefined).length;
  if (ddif || (!object.needs.catalog && sql.incomplete === undefined)) {
    for (const fact of ['check_table', 'conversion_exit', 'reference']) having[fact] = count(fact);
  }
  const valuesRead = object.needs.values
    ? ddif && object.dfies.every((raw) => raw.values_unread === undefined)
    : values.values !== undefined && values.incomplete === undefined;
  if (valuesRead) having.fixed_values = count('fixed_values');
  return having;
}

const data = [];
const summaryObjects = [];
const unread = [];
for (const object of objects) {
  if (!object.exists && object.dfies === undefined) {
    const why = [`the field list: ${object.failed}`];
    if (sqlWhy !== undefined) why.push(`the dictionary tables: ${sqlWhy}`);
    else if (sql.incomplete !== undefined) why.push(`the DD03L read is incomplete: ${sql.incomplete}`);
    else why.push('DD03L holds no active field of it');
    if (object.laterWhy !== undefined) why.push(...object.laterWhy);
    // Missing only where DDIF_FIELDINFO_GET (ALL_TYPES) raised NOT_FOUND; anything less is said as not read, with its evidence.
    if (object.notFound) {
      const missing = `no active table, structure or view of this name: ${why.join('; ')}`;
      summaryObjects.push({ name: object.name, missing });
      unread.push({ object: object.name, ...gap('the object', missing) });
      continue;
    }
    const notRead = why.join('; ');
    summaryObjects.push({ name: object.name, not_read: notRead });
    const ways = [sqlWhy === undefined ? undefined : HOW.sql, laterHow(object)].filter((each) => each !== undefined);
    unread.push({ object: object.name, ...gap('the object', notRead, ways.length === 0 ? undefined : ways.join(', or ')) });
    continue;
  }
  const fields = catalogOf(object);
  const ddif = object.dfies !== undefined;
  const laterWhy = (object.laterWhy ?? []).join('; ');
  if (object.list === undefined) object.unread.unshift(gap('the kind and the description', `the field list: ${object.failed}`));
  if (!ddif) {
    object.unread.push(gap('the offsets', `no table holds them; ${laterWhy}`, laterHow(object)));
    if (object.needs.catalog) object.unread.push(gap('positions, domains, check tables, internal types and lengths, output lengths, conversion exits, lowercase flags, labels and fixed values', `${sqlWhy ?? 'DD03L holds no active field of it'}; ${laterWhy}`, sqlWhy === undefined ? laterHow(object) : [HOW.sql, laterHow(object)].filter((each) => each !== undefined).join(', or ')));
    else {
      if (object.needs.labels) object.unread.push(gap('the labels and the fixed value texts', `the SQL read cannot tell the logon language: ${languageWhy}; ${laterWhy}`, ['give language', laterHow(object)].filter((each) => each !== undefined).join(', or ')));
      if (values.values === undefined) object.unread.push(gap('the fixed values', `${valuesWhy}; ${laterWhy}`, [HOW.sql, laterHow(object)].filter((each) => each !== undefined).join(', or ')));
      // DD03L leaves a substructure's and a deep component's internal type and length empty, and no table holds the output length of a field typed without a data element.
      const unsized = fields.filter((field) => field.internal_type === undefined || field.internal_length === undefined || field.output_length === undefined).map((field) => field.name);
      if (unsized.length > 0) object.unread.push(gap(`the internal type, internal length or output length of ${unsized.length} field(s) (${unsized.join(', ')})`, `no table holds them for a substructure, a deep component or a field typed without a data element; ${laterWhy}`, laterHow(object)));
    }
  }
  const catalog = { name: object.name };
  if (object.list?.object_type !== undefined) catalog.object_type = object.list.object_type;
  if (object.list?.description !== undefined) catalog.description = object.list.description;
  catalog.fields = fields;
  if (Array.isArray(object.list?.includes) && object.list.includes.length > 0) catalog.includes = object.list.includes;
  data.push(catalog);
  const said = { name: object.name };
  if (catalog.object_type !== undefined) said.kind = catalog.object_type;
  if (catalog.description !== undefined) said.description = catalog.description;
  said.fields = fields.length;
  const components = fields.filter((field) => field.name.includes('-')).length;
  if (components > 0) Object.assign(said, { top_level: fields.length - components, components });
  Object.assign(said, { having: havingOf(object, fields) });
  said.routes = object.routes;
  summaryObjects.push(said);
  for (const each of object.unread) unread.push({ object: object.name, ...each });
}

return {
  summary: {
    ...(unread.length > 0 ? { unread } : {}),
    routes: [...new Set(summaryObjects.flatMap((each) => each.routes ?? []))],
    objects: summaryObjects,
    ...helper,
  },
  data,
};

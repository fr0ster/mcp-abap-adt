/**
 * @summary Reads the field catalog of tables, structures and database
 * views: each field's offset, domain, check table, internal type and
 * lengths, conversion exit, labels and fixed values — what the resolved
 * field list of HandlerGet (part fields) does not state — added to that list. The
 * field list comes from HandlerGet (part fields) where it is served, read for every
 * object side by side; the rest from DDIF_FIELDINFO_GET with DO_NOT_WRITE
 * (it writes nothing), called inside a temporary helper class it creates in
 * $TMP, runs and deletes at the end, also when a step failed.
 * @arg objects string[] The tables, structures or database views.
 * @arg [language] string The one-letter SAP language key of the labels and fixed value texts (default the logon language).
 * @arg [package] string The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package).
 * @arg [transport] string The transport request for a package that is not local.
 * @returns { resources, next, class_name, deleted }: the result is stored whole as one session resource, JSON { objects: [{ name, object_type?, description?, fields: [{ name, key?, data_element?, type?, length?, decimals?, include?, level?, text?, position, offset, domain?, check_table?, internal_type, internal_length, output_length, reference?, conversion_exit?, lowercase?, labels?, fixed_values? }], includes? } or { name, missing }], class_name, deleted }: per object its fields in order, the list's facts with the catalog's added (labels short, medium, long and heading; fixed values each { low, high?, text }); missing says why an object has no catalog. The answer names that resource in resources with a line saying what it holds, and next says to read it with ReadResource; the route and the helper class are answered beside.
 * @calls HandlerCreate
 * @calls HandlerLock
 * @calls HandlerUpdate
 * @calls HandlerActivate
 * @calls HandlerProfileRun
 * @calls HandlerDelete
 * @calls [HandlerGet]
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
  const holds = `the field catalogs of ${result.objects.length} objects, each field with its offset, domain, check table, labels and fixed values`;
  const answer = await mcp.call(
    'WriteResource',
    { kind: 'transfer', text: JSON.stringify(result), description: `read-field-catalog / ${holds}`, mime_type: 'application/json' },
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

const pkg = String(args.package ?? '$TMP').toUpperCase();
const transport = args.transport === undefined ? {} : { transport_request: String(args.transport).toUpperCase() };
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

// ---- the field lists ---------------------------------------------------------

/**
 * Each object's resolved field list, or undefined for one the server reads
 * none of: one read per object, over session keys 1 … (the helper class
 * keeps key 0).
 */
async function fieldLists() {
  const lanes = Math.max(1, parallel - 1);
  const lists = new Array(names.length);
  let next = 0;
  const lane = async (key) => {
    while (next < names.length) {
      const at = next;
      next += 1;
      try {
        lists[at] = await readFields(names[at], key);
      } catch {
        lists[at] = undefined;
      }
    }
  };
  const running = [];
  for (let key = 0; key < Math.min(lanes, names.length); key += 1) running.push(lane(parallel > 1 ? key + 1 : 0));
  await Promise.all(running);
  return lists;
}

/** One object's resolved field list (HandlerGet, part fields). */
async function readFields(name, key) {
  return call('HandlerGet', { object_type: 'TABLE', table_name: name, part: 'fields' }, key);
}

// ---- the catalog ---------------------------------------------------------------

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RFD:';

/** The DFIES facts a field line carries, in order, before its texts. */
const FACTS = ['position', 'offset', 'domname', 'checktable', 'inttype', 'intlen', 'outputlen', 'datatype', 'leng', 'decimals', 'reftable', 'reffield', 'convexit', 'lowercase', 'keyflag', 'rollname'];

/** A field's labels, each on its own line after the field: S short, M medium, L long, H heading, T the field text. */
const LABELS = { S: 'scrtext_s', M: 'scrtext_m', L: 'scrtext_l', H: 'reptext', T: 'fieldtext' };

/**
 * The helper class: for each object (`O<index>`) DDIF_FIELDINFO_GET with
 * DO_NOT_WRITE (`C<subrc>`), then each field (`F<lfieldname>;<facts>`), its
 * labels (`S`, `M`, `L`, `H`, `T`) and, where the field has fixed values,
 * those read for the field alone (`V<low>;<high>;<option>;<text>`).
 */
function helperSource(className) {
  const lower = className.toLowerCase();
  const reads = names.flatMap((name, index) => [
    `    out->write( |${MARK}O${index}| ).`,
    `    catalog_of( object = '${name}' out = out ).`,
  ]);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    '  PRIVATE SECTION.',
    '    METHODS catalog_of IMPORTING object TYPE ddobjname out TYPE REF TO if_oo_adt_classrun_out.',
    `    DATA language TYPE sy-langu VALUE '${language}'.`,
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
    '    DATA values TYPE STANDARD TABLE OF ddfixvalue WITH DEFAULT KEY.',
    '    DATA value TYPE ddfixvalue.',
    "    CALL FUNCTION 'DDIF_FIELDINFO_GET'",
    "      EXPORTING tabname = object langu = language do_not_write = 'X'",
    '      TABLES dfies_tab = fields',
    '      EXCEPTIONS not_found = 1 internal_error = 2 OTHERS = 3.',
    `    out->write( |${MARK}C{ sy-subrc }| ).`,
    '    IF sy-subrc <> 0.',
    '      RETURN.',
    '    ENDIF.',
    '    LOOP AT fields INTO field.',
    // The facts in pieces joined with &&, so no source line grows long.
    `      out->write( |${MARK}F{ field-lfieldname }|`,
    ...FACTS.map((fact, at) => `        && |;{ field-${fact} }|${at === FACTS.length - 1 ? ' ).' : ''}`),
    ...Object.entries(LABELS).map(([mark, label]) => `      out->write( |${MARK}${mark}{ field-${label} }| ).`),
    "      IF field-valexi = 'X'.",
    '        CLEAR: values, single.',
    "        CALL FUNCTION 'DDIF_FIELDINFO_GET'",
    "          EXPORTING tabname = object lfieldname = field-lfieldname langu = language do_not_write = 'X'",
    '          IMPORTING dfies_wa = single',
    '          TABLES fixed_values = values',
    '          EXCEPTIONS not_found = 1 internal_error = 2 OTHERS = 3.',
    '        LOOP AT values INTO value.',
    `          out->write( |${MARK}V{ value-low };{ value-high };{ value-option };{ value-ddtext }| ).`,
    '        ENDLOOP.',
    '      ENDIF.',
    '    ENDLOOP.',
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** A NUMC fact as a number. */
function numberOf(text) {
  return Number(String(text ?? '').trim() || '0');
}

/** The catalog row of a field: its facts as the answer names them, an empty fact left out. */
function catalogOf(facts) {
  const fact = (name) => String(facts[FACTS.indexOf(name)] ?? '').trim();
  const row = { position: numberOf(fact('position')), offset: numberOf(fact('offset')) };
  if (fact('domname') !== '') row.domain = fact('domname');
  if (fact('checktable') !== '') row.check_table = fact('checktable');
  row.internal_type = fact('inttype');
  row.internal_length = numberOf(fact('intlen'));
  row.output_length = numberOf(fact('outputlen'));
  if (fact('reftable') !== '') row.reference = `${fact('reftable')}-${fact('reffield')}`;
  if (fact('convexit') !== '') row.conversion_exit = fact('convexit');
  if (fact('lowercase') === 'X') row.lowercase = true;
  // Kept for an object whose field list the server does not read.
  row.dfies = { key: fact('keyflag') === 'X', data_element: fact('rollname'), type: fact('datatype'), length: numberOf(fact('leng')), decimals: numberOf(fact('decimals')) };
  return row;
}

/** The label a label line names. */
const LABEL_NAMES = { S: 'short', M: 'medium', L: 'long', H: 'heading' };

/** Per object: the catalog rows in order, or the sy-subrc that refused it; no end mark is an error. */
function readOutput(output) {
  const catalogs = names.map(() => ({ fields: [] }));
  let catalog;
  let field;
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
      field = undefined;
    } else if (kind === 'C' && catalog !== undefined) {
      if (text.trim() !== '0') catalog.subrc = text.trim();
    } else if (kind === 'F' && catalog !== undefined) {
      const fields = text.split(';');
      field = { name: fields[0].trim(), ...catalogOf(fields.slice(1)) };
      catalog.fields.push(field);
    } else if (LABEL_NAMES[kind] !== undefined && field !== undefined) {
      const label = text.trimEnd();
      if (label !== '') {
        field.labels = field.labels ?? {};
        field.labels[LABEL_NAMES[kind]] = label;
      }
    } else if (kind === 'T' && field !== undefined) {
      field.dfies.text = text.trimEnd();
    } else if (kind === 'V' && field !== undefined) {
      const [low, high, , ...words] = text.split(';');
      const value = { low: String(low ?? '').trimEnd() };
      if (String(high ?? '').trim() !== '') value.high = String(high).trimEnd();
      value.text = words.join(';').trimEnd();
      field.fixed_values = field.fixed_values ?? [];
      field.fixed_values.push(value);
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  return catalogs;
}

/** DDIF_FIELDINFO_GET's exceptions, by sy-subrc. */
const REFUSALS = {
  1: 'no such table, structure or view, or it is not active',
  2: 'DDIF_FIELDINFO_GET failed (internal error)',
  3: 'DDIF_FIELDINFO_GET failed',
};

/** One object's answer: the list's fields with the catalog's facts added, in the list's order. */
function objectOf(name, list, catalog) {
  if (catalog.subrc !== undefined) return { name, missing: REFUSALS[Number(catalog.subrc)] ?? `DDIF_FIELDINFO_GET answered sy-subrc ${catalog.subrc}` };
  const byName = new Map(catalog.fields.map((row) => [row.name, row]));
  const merged = [];
  const answer = { name };
  if (list !== undefined) {
    if (list.object_type !== undefined) answer.object_type = list.object_type;
    if (list.description !== undefined) answer.description = list.description;
    for (const listed of list.fields ?? []) {
      const row = byName.get(String(listed.name ?? '').toUpperCase());
      byName.delete(String(listed.name ?? '').toUpperCase());
      if (row === undefined) {
        merged.push(listed);
        continue;
      }
      const { dfies, ...facts } = row;
      merged.push({ ...listed, ...facts });
    }
  }
  // A field the list does not name (or every field, where no list was read): its own facts.
  for (const row of byName.values()) {
    const { dfies, ...facts } = row;
    const own = { name: row.name };
    if (dfies.key) own.key = true;
    if (dfies.data_element !== '') own.data_element = dfies.data_element;
    own.type = dfies.type;
    own.length = dfies.length;
    if (dfies.decimals > 0) own.decimals = dfies.decimals;
    if (dfies.text !== undefined && dfies.text !== '') own.text = dfies.text;
    merged.push({ ...own, ...facts });
  }
  answer.fields = merged;
  if (list !== undefined && Array.isArray(list.includes) && list.includes.length > 0) answer.includes = list.includes;
  return answer;
}

const className = helperName('RFD');
const [lists, catalogs] = await Promise.all([
  fieldLists(),
  inHelperClass(className, helperSource(className), 'Temporary: reads a field catalog', readOutput),
]);
return stored({
  objects: names.map((name, at) => objectOf(name, lists[at], catalogs[at])),
  class_name: className,
  deleted: true,
});

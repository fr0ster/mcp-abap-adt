/**
 * @script read-field-catalog
 * @description Reads the field catalog ADT leaves out of a field list — offsets, domains,
 * labels, fixed values — of tables, structures and views; stores each in a
 * session resource, returns the index.
 * @input {
 *   "type": "object",
 *   "description": "Reads the field catalog of tables, structures and database views: each field's offset, domain, check table, internal type and lengths, conversion exit, labels and fixed values — what the resolved field list of HandlerGet (part fields) does not state — added to that list. The field list comes from HandlerGet (part fields) where it is served, read for every object side by side; the rest from DDIF_FIELDINFO_GET with DO_NOT_WRITE (it writes nothing), called inside a temporary helper class, only where the server allows temporary objects (--allow-temporary-objects; else it says so and creates nothing): created in the package and under the name the server gives, run and deleted at the end, also when a step failed. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RFD_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there. A field's fixed values come from a second call for that field. An object whose field list is unread keeps the catalog's own facts, and one whose catalog SAP refuses keeps its list.",
 *   "properties": {
 *     "objects": {"type": "array", "items": {"type": "string"}, "description": "The tables, structures or database views."},
 *     "language": {"type": "string", "description": "The one-letter SAP language key of the labels and fixed value texts (default the logon language)."}
 *   },
 *   "required": ["objects"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { objects: [{ name, object_type?, description?, fields: [{ name, key?, data_element?, type?, length?, decimals?, include?, level?, text?, position, offset, domain?, check_table?, internal_type, internal_length, output_length, reference?, conversion_exit?, lowercase?, labels?, fixed_values?, fixed_values_unread? }], includes?, unread? } or { name, missing, unread? }], class_name, deleted, delete_failed? }: per object its fields in order, the list's facts with the catalog's added (labels short, medium, long and heading; fixed values each { low, high?, text }); missing says why an object has neither; unread names the half of an object that was not read, the field list or the catalog, with why, its fields then holding the facts of the other; fixed_values_unread says why a field that has fixed values is without them; class_name is the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name. It is stored unit by unit, each object's field catalog a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with ReadResource; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result (the route, the helper class) are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored", "class_name", "deleted"]
 * }
 * @purpose Reads the dictionary facts of each component of tables, structures and views: offsets, domains, check tables, labels and fixed values.
 * @calls [HandlerCreate]
 * @calls [HandlerLock]
 * @calls [HandlerUpdate]
 * @calls [HandlerActivate]
 * @calls [HandlerProfileRun]
 * @calls [HandlerDelete]
 * @calls [HandlerGet]
 * @calls WriteResource
 * @route helper-class: temporary-class
 * @kind onprem
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-field-catalog';

/** The units the result is stored in: one object's field catalog, each. */
const UNITS = {
  objects: {
    list: true,
    unit: (object) => object.name,
    holds: (object) => `the field catalog of ${object.name}: ${object.fields === undefined ? `missing, ${oneLine(object.missing ?? 'not read')}` : `${object.fields.length} fields${object.unread === undefined ? '' : `, not read: ${oneLine(object.unread.join('; '))}`}`}`,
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
        lists[at] = { list: await readFields(names[at], key) };
      } catch (error) {
        lists[at] = { failed: String(error?.message ?? error) };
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

/** `text` as a literal of ABAP and of its SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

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
    `    catalog_of( object = ${literal(name)} out = out ).`,
  ]);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    '  PRIVATE SECTION.',
    '    METHODS catalog_of IMPORTING object TYPE ddobjname out TYPE REF TO if_oo_adt_classrun_out.',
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
    '        IF sy-subrc <> 0.',
    `          out->write( |${MARK}N{ sy-subrc }| ).`,
    '        ENDIF.',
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
    } else if (kind === 'N' && field !== undefined) {
      field.fixed_values_unread = refusalOf(text.trim());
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

/** Why DDIF_FIELDINFO_GET refused, from its sy-subrc. */
function refusalOf(subrc) {
  return REFUSALS[Number(subrc)] ?? `DDIF_FIELDINFO_GET answered sy-subrc ${subrc}`;
}

/**
 * One object's answer: the list's fields with the catalog's facts added, in
 * the list's order. A half that was not read is named in `unread`, and the
 * other kept; without both the object is missing.
 */
function objectOf(name, { list, failed }, catalog) {
  const unread = failed === undefined ? [] : [`the field list: ${failed}`];
  if (catalog.subrc !== undefined) {
    const refusal = refusalOf(catalog.subrc);
    if (list === undefined) return { name, missing: refusal, unread };
    unread.push(`the catalog: ${refusal}`);
  }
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
  if (unread.length > 0) answer.unread = unread;
  answer.fields = merged;
  if (list !== undefined && Array.isArray(list.includes) && list.includes.length > 0) answer.includes = list.includes;
  return answer;
}

if (!temporary.allowed) throw lacking('the field catalog (DDIF_FIELDINFO_GET)', [HELPER_WAY]);
const className = helperName('RFD');
const [lists, { result: catalogs, helper }] = await Promise.all([
  fieldLists(),
  inHelperClass(className, helperSource(className), 'Temporary: reads a field catalog', readOutput),
]);
return stored({
  objects: names.map((name, at) => objectOf(name, lists[at], catalogs[at])),
  ...helper,
});

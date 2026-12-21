/**
 * @script read-screens
 * @description Reads the screens of programs, which ADT does not serve: their list, titles and
 * field texts, their fields and flow logic; stores each in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads the screens (dynpros) of programs, which ADT does not serve: each screen's type, its titles and its field texts in every language from the screen tables (D020S, D020T, D021T) with the SQL read where the server serves it; its header, containers, fields and flow logic with RPY_DYNPRO_READ inside a temporary helper class, only where the server allows temporary objects (--allow-temporary-objects): created in the package and under the name the server gives, run and deleted at the end, also when a step failed. Without the permission the list, titles and field texts are answered and gaps names what is lacking; without the SQL read the helper class selects the tables itself; without either it says so and creates nothing. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RSC_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there. RPY_DYNPRO_READ is callable only inside the system, so the helper class is its one way.",
 *   "properties": {
 *     "programs": {"type": "array", "items": {"type": "string"}, "description": "The programs whose screens are read: a report, a module pool, or a function group's main program (SAPL and the group's name)."},
 *     "screens": {"type": "array", "items": {"type": "string"}, "description": "The screen numbers to read of each program, up to four digits each (absent: every screen of each program)."}
 *   },
 *   "required": ["programs"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { screens: [{ program, screen, type, titles, field_texts, header?, containers?, fields?, flow_logic?, params?, unread? }], absent?, gaps?, route, class_name?, deleted?, delete_failed?, incomplete? }: each screen with its type (N normal, M modal dialog box, I subscreen, S selection screen; from D020S, else from the header), its titles and its field texts by language ({ E: text } and { FIELD: { E: text } }), and, where the helper class read it, RPY_DYNPRO_READ's header, containers and fields (each with SAP's component names in lower case, as the module gives them; their texts in the logon language) and the flow logic as its source lines; params where the screen has any; unread says why one screen's header, fields and flow logic were not read; absent names each program, or program and screen, asked for with no screen found; gaps names what was not read for every screen and what it needs; route is sql, sql+helper-class or helper-class; class_name is the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. It is stored unit by unit, each screen a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with ReadResource; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result (the route, the helper class, absent, gaps) are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "absent": {"type": "array"},
 *     "gaps": {"type": "array"},
 *     "route": {"type": "string"},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored"]
 * }
 * @purpose Reads the screens of programs: their titles, element texts, header, containers, elements and flow logic.
 * @calls [HandlerCreate]
 * @calls [HandlerLock]
 * @calls [HandlerUpdate]
 * @calls [HandlerActivate]
 * @calls [HandlerProfileRun]
 * @calls [HandlerDelete]
 * @calls [HandlerGetData]
 * @calls WriteResource
 * @route sql+helper-class: tool HandlerGetData, temporary-class
 * @route sql: tool HandlerGetData
 * @route helper-class: temporary-class
 * @kind onprem
 * @tables D020S, D020T, D021T
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-screens';

/** The units the result is stored in: one screen, each. */
const UNITS = {
  screens: {
    list: true,
    unit: (screen) => `${screen.program} ${screen.screen}`,
    holds: (screen) =>
      `screen ${screen.screen} of ${screen.program}: ${Object.keys(screen.field_texts).length} field texts${screen.fields === undefined ? '' : `, ${screen.fields.length} fields, ${screen.flow_logic.length} flow logic lines`}${screen.unread === undefined ? '' : `, not read: ${oneLine(screen.unread)}`}`,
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


/** Whether `text` holds only upper-case letters, digits, `_` and `/`, at most `most`, and is not empty. */
function plainName(text, most) {
  if (text === '' || text.length > most) return false;
  for (const character of text) {
    const letter = character >= 'A' && character <= 'Z';
    const digit = character >= '0' && character <= '9';
    if (!letter && !digit && character !== '_' && character !== '/') return false;
  }
  return true;
}

/** Whether `text` holds only digits, one to four. */
function screenNumber(text) {
  if (text === '' || text.length > 4) return false;
  for (const character of text) {
    if (character < '0' || character > '9') return false;
  }
  return true;
}

const programs = [];
for (const [at, each] of (args.programs ?? []).entries()) {
  const name = String(each ?? '').trim().toUpperCase();
  if (!plainName(name, 40)) throw new Error(`programs[${at}] must be a program name: letters, digits, _ and /, at most 40`);
  // A program asked for twice is read once.
  if (!programs.includes(name)) programs.push(name);
}
if (programs.length === 0) throw new Error('programs must name a program, at least one');
const numbers = [];
for (const [at, each] of (args.screens ?? []).entries()) {
  const number = String(each ?? '').trim();
  if (!screenNumber(number)) throw new Error(`screens[${at}] must be a screen number: one to four digits`);
  const padded = number.padStart(4, '0');
  if (!numbers.includes(padded)) numbers.push(padded);
}

/**
 * Where and under which name a temporary helper class may be created: the
 * server's rule (`--allow-temporary-objects`), as `mcp.temporaryObjects`
 * tells it. Without the permission no class is created.
 */
const temporary = mcp.temporaryObjects;

/** The way through a temporary helper class, as a lacking read names it. */
const HELPER_WAY = 'a temporary helper class (start the server with --allow-temporary-objects)';

/** The error of a read with no way here: what it needs, and each way it could take. */
function lacking(need, ways) {
  return new Error(`${need}: this read needs ${ways.join(', or ')}; none is there, so nothing was read and nothing was created`);
}

/** The run's bound of calls in flight: the session keys its reads spread over. */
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

// ---- the screens -----------------------------------------------------------------

/** `text` as a literal of ABAP and of its SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** A list of values as SQL writes it, in pieces of a line each. */
function listParts(values) {
  return values.map((value, at) => `${literal(value)}${at === values.length - 1 ? '' : ','}`);
}

/**
 * The condition on the screen tables, the same in the SQL read and in ABAP
 * SQL, as its parts (each a line of its own in the helper class): the
 * programs, and the screen numbers where some are asked for; `column` is
 * the table's column of the screen number.
 */
function conditionParts(column) {
  const parts = ['prog IN (', ...listParts(programs), ')'];
  return numbers.length === 0 ? parts : [...parts, `AND ${column} IN (`, ...listParts(numbers), ')'];
}

const LIST = 'SELECT prog, dnum, type FROM d020s';
const TITLES = 'SELECT prog, dynr, lang, dtxt FROM d020t';
const TEXTS = 'SELECT prog, dynr, lang, fldn, dtxt FROM d021t';

/** RPY_DYNPRO_READ's exceptions, by sy-subrc. */
const REFUSALS = {
  1: 'RPY_DYNPRO_READ cancelled the read',
  2: 'RPY_DYNPRO_READ found no such screen',
  3: 'RPY_DYNPRO_READ refused it: no authorization',
  4: 'RPY_DYNPRO_READ failed',
};

/** What the screens need where they were read without the helper class. */
const HELPER_GAP = `the header, containers, fields and flow logic of each screen: RPY_DYNPRO_READ is called inside ${HELPER_WAY}`;

/** A read's rows by the key of a screen (`<program> <screen>`), in the order they came. */
function byScreen(rows, column) {
  const grouped = new Map();
  for (const row of rows) {
    const key = `${cell(row, 'PROG')} ${cell(row, column)}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(row);
  }
  return grouped;
}

/**
 * The screens as answered, from the list rows (D020S), the title rows
 * (D020T) and the field text rows (D021T), and where the helper class read
 * them, its screens by their key; ordered by program as asked, then by
 * screen number.
 */
function screensOf(listed, titleRows, textRows, read) {
  const titles = byScreen(titleRows, 'DYNR');
  const texts = byScreen(textRows, 'DYNR');
  const screens = listed.map((row) => {
    const program = cell(row, 'PROG');
    const screen = cell(row, 'DNUM');
    const key = `${program} ${screen}`;
    const answer = { program, screen, type: cell(row, 'TYPE'), titles: {}, field_texts: {} };
    for (const title of titles.get(key) ?? []) answer.titles[cell(title, 'LANG')] = cell(title, 'DTXT');
    const fieldTexts = [...(texts.get(key) ?? [])].sort((first, second) => cell(first, 'FLDN').localeCompare(cell(second, 'FLDN')));
    for (const text of fieldTexts) {
      const field = cell(text, 'FLDN');
      if (answer.field_texts[field] === undefined) answer.field_texts[field] = {};
      answer.field_texts[field][cell(text, 'LANG')] = cell(text, 'DTXT');
    }
    const found = read?.get(key);
    if (found === undefined) return answer;
    if (found.unread !== undefined) return { ...answer, unread: found.unread };
    const header = { ...(found.header ?? {}) };
    delete header.program;
    delete header.screen;
    return {
      ...answer,
      // D020S may hold no type: the header's is the screen's.
      type: answer.type === '' ? String(header.type ?? '') : answer.type,
      header,
      containers: found.containers,
      fields: found.fields,
      flow_logic: found.flow,
      ...(found.params.length === 0 ? {} : { params: found.params }),
    };
  });
  const rank = (program) => programs.indexOf(program);
  return screens.sort((first, second) => rank(first.program) - rank(second.program) || first.screen.localeCompare(second.screen));
}

/** Each program, or program and screen number, asked for with no screen among `screens`. */
function absentOf(screens) {
  const absent = [];
  for (const program of programs) {
    const found = screens.filter((screen) => screen.program === program);
    if (found.length === 0) absent.push(program);
    else for (const number of numbers) if (!found.some((screen) => screen.screen === number)) absent.push(`${program} ${number}`);
  }
  return absent.length === 0 ? {} : { absent };
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RSC:';

/**
 * The helper class: RPY_DYNPRO_READ for each screen of `listed` (or, with
 * none, of its own SELECT of D020S, written with the titles of D020T as
 * `T` and the field texts of D021T as `X`), each screen written as
 * `S<subrc>;<program>;<screen>;<type>`, then its header (`H`), containers
 * (`C`), fields (`F`) and params (`P`), each a row whose elementary
 * components that hold a value follow as `V<NAME>=<value>`, and its flow
 * logic, a source line each (`L`).
 */
function helperSource(className, listed) {
  const lower = className.toLowerCase();
  const where = (column) => conditionParts(column).map((part) => `        ${part}`);
  const fill =
    listed === undefined
      ? [
          `    ${LIST}`,
          '      WHERE',
          ...where('dnum'),
          '      INTO CORRESPONDING FIELDS OF TABLE @screens.',
          `    ${TITLES}`,
          '      WHERE',
          ...where('dynr'),
          '      INTO TABLE @DATA(titles).',
          '    LOOP AT titles INTO DATA(title).',
          `      out->write( |${MARK}T{ title-prog };{ title-dynr };{ title-lang };{ title-dtxt }| ).`,
          '    ENDLOOP.',
          `    ${TEXTS}`,
          '      WHERE',
          ...where('dynr'),
          '      INTO TABLE @DATA(texts).',
          '    LOOP AT texts INTO DATA(text).',
          `      out->write( |${MARK}X{ text-prog };{ text-dynr };{ text-lang };{ text-fldn };{ text-dtxt }| ).`,
          '    ENDLOOP.',
        ]
      : listed.map((screen) => `    APPEND VALUE #( prog = ${literal(screen.program)} dnum = ${literal(screen.screen)} ) TO screens.`);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    '  PRIVATE SECTION.',
    '    METHODS dump IMPORTING tag TYPE string row TYPE any out TYPE REF TO if_oo_adt_classrun_out.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD dump.',
    `    out->write( |${MARK}{ tag }| ).`,
    '    DATA(description) = CAST cl_abap_structdescr( cl_abap_typedescr=>describe_by_data( row ) ).',
    '    LOOP AT description->components INTO DATA(component).',
    '      ASSIGN COMPONENT component-name OF STRUCTURE row TO FIELD-SYMBOL(<value>).',
    '      IF sy-subrc = 0 AND <value> IS NOT INITIAL',
    '         AND cl_abap_typedescr=>describe_by_data( <value> )->kind = cl_abap_typedescr=>kind_elem.',
    `        out->write( |${MARK}V{ component-name }={ <value> }| ).`,
    '      ENDIF.',
    '    ENDLOOP.',
    '  ENDMETHOD.',
    '',
    '  METHOD if_oo_adt_classrun~main.',
    '    DATA screens TYPE STANDARD TABLE OF d020s WITH DEFAULT KEY.',
    '    DATA header TYPE rpy_dyhead.',
    '    DATA containers TYPE dycatt_tab.',
    '    DATA fields TYPE dyfatc_tab.',
    '    DATA flow TYPE STANDARD TABLE OF rpy_dyflow WITH DEFAULT KEY.',
    '    DATA params TYPE STANDARD TABLE OF rpy_dypara WITH DEFAULT KEY.',
    ...fill,
    '    LOOP AT screens INTO DATA(screen).',
    '      CLEAR: header, containers, fields, flow, params.',
    "      CALL FUNCTION 'RPY_DYNPRO_READ'",
    '        EXPORTING progname = screen-prog dynnr = screen-dnum',
    '        IMPORTING header = header',
    '        TABLES containers = containers fields_to_containers = fields flow_logic = flow params = params',
    '        EXCEPTIONS cancelled = 1 not_found = 2 permission_error = 3 OTHERS = 4.',
    '      DATA(subrc) = sy-subrc.',
    `      out->write( |${MARK}S{ subrc };{ screen-prog };{ screen-dnum };{ screen-type }| ).`,
    '      IF subrc = 0.',
    '        dump( tag = `H` row = header out = out ).',
    '        LOOP AT containers INTO DATA(container).',
    '          dump( tag = `C` row = container out = out ).',
    '        ENDLOOP.',
    '        LOOP AT fields INTO DATA(field).',
    '          dump( tag = `F` row = field out = out ).',
    '        ENDLOOP.',
    '        LOOP AT flow INTO DATA(line).',
    `          out->write( |${MARK}L{ line-line }| ).`,
    '        ENDLOOP.',
    '        LOOP AT params INTO DATA(param).',
    '          dump( tag = `P` row = param out = out ).',
    '        ENDLOOP.',
    '      ENDIF.',
    '    ENDLOOP.',
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/**
 * What the class wrote: its screens by their key (`<program> <screen>`),
 * each `{ header, containers, fields, flow, params }` or `{ unread }`; the
 * list rows of the screens (D020S); and, where it selected them, the title
 * and field text rows. No end mark is an error.
 */
function readOutput(output) {
  const read = new Map();
  const listed = [];
  const titles = [];
  const texts = [];
  let current;
  let row;
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    const tag = rest.slice(0, 1);
    const fields = rest.slice(1).split(';');
    const from = (first) => fields.slice(first).join(';').trimEnd();
    const field = (index) => String(fields[index] ?? '').trim();
    const reading = current !== undefined && current.unread === undefined;
    if (rest.startsWith('END')) {
      ended = true;
    } else if (tag === 'S') {
      const subrc = field(0);
      listed.push({ PROG: field(1), DNUM: field(2), TYPE: from(3) });
      current = subrc === '0' ? { containers: [], fields: [], flow: [], params: [] } : { unread: `the header, containers, fields and flow logic: ${REFUSALS[Number(subrc)] ?? `RPY_DYNPRO_READ answered sy-subrc ${subrc}`}` };
      read.set(`${field(1)} ${field(2)}`, current);
      row = undefined;
    } else if (tag === 'H' && reading) {
      row = {};
      current.header = row;
    } else if ((tag === 'C' || tag === 'F' || tag === 'P') && reading) {
      row = {};
      if (tag === 'C') current.containers.push(row);
      else if (tag === 'F') current.fields.push(row);
      else current.params.push(row);
    } else if (tag === 'V' && row !== undefined) {
      const named = rest.slice(1);
      const equals = named.indexOf('=');
      if (equals > 0) row[named.slice(0, equals).toLowerCase()] = named.slice(equals + 1).trimEnd();
    } else if (tag === 'L' && reading) {
      current.flow.push(rest.slice(1).trimEnd());
    } else if (tag === 'T') {
      titles.push({ PROG: field(0), DYNR: field(1), LANG: field(2), DTXT: from(3) });
    } else if (tag === 'X') {
      texts.push({ PROG: field(0), DYNR: field(1), LANG: field(2), FLDN: field(3), DTXT: from(4) });
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  return { read, listed, titles, texts };
}

/** The screens by SQL: the list, the titles and the field texts side by side; undefined where the server reads no SQL. */
async function bySql() {
  const where = (column) => conditionParts(column).join(' ');
  const per = programs.length * Math.max(numbers.length, 20);
  const [listed, titles, texts] = await Promise.all([
    sqlRows(`${LIST} WHERE ${where('dnum')}`, per, 0, 'the screens (D020S)'),
    sqlRows(`${TITLES} WHERE ${where('dynr')}`, per * 2, 1 % parallel, 'the screen titles (D020T)'),
    sqlRows(`${TEXTS} WHERE ${where('dynr')}`, per * 20, 2 % parallel, 'the field texts (D021T)'),
  ]);
  if (listed.refused !== undefined) return undefined;
  const gaps = [titles.refused, texts.refused].filter((each) => each !== undefined);
  const incomplete = [listed.incomplete, titles.incomplete, texts.incomplete].filter((each) => each !== undefined);
  return { listed: listed.rows, titles: titles.rows ?? [], texts: texts.rows ?? [], gaps, incomplete, whole: listed.incomplete === undefined };
}

const className = helperName('RSC');
const description = 'Temporary: reads screens';
const sql = await bySql();
if (sql === undefined) {
  if (!temporary.allowed) throw lacking('the screens (D020S)', ['the SQL read (HandlerGetData: start the server with --enable-data-tools)', HELPER_WAY]);
  const { result, helper } = await inHelperClass(className, helperSource(className, undefined), description, readOutput);
  const screens = screensOf(result.listed, result.titles, result.texts, result.read);
  return stored({ screens, ...absentOf(screens), route: 'helper-class', ...helper });
}
const short = sql.incomplete.length === 0 ? {} : { incomplete: sql.incomplete };
const listed = screensOf(sql.listed, sql.titles, sql.texts, undefined);
const absent = sql.whole ? absentOf(listed) : {};
if (listed.length === 0 || !temporary.allowed) {
  const gaps = [...sql.gaps, ...(listed.length === 0 ? [] : [HELPER_GAP])];
  return stored({ screens: listed, ...absent, ...(gaps.length === 0 ? {} : { gaps }), route: 'sql', ...short });
}
const { result, helper } = await inHelperClass(className, helperSource(className, listed), description, readOutput);
const screens = screensOf(sql.listed, sql.titles, sql.texts, result.read);
return stored({ screens, ...absent, ...(sql.gaps.length === 0 ? {} : { gaps: sql.gaps }), route: 'sql+helper-class', ...short, ...helper });

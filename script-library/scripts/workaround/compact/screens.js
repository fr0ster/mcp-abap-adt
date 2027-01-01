/**
 * @script screens
 * @description Reads and writes the screens (dynpros) of programs, which ADT does not serve;
 * returns { summary, data }, what was not read said first in the summary.
 * @input {
 *   "type": "object",
 *   "description": "Reads or writes the screens (dynpros) of programs, which ADT does not serve. action read: each screen's type, its titles and its field texts in every language from the screen tables (D020S, D020T, D021T) by the SQL read where the server serves it (--enable-data-tools), one read per table for every screen; its elements and flow logic, the active version, by SVRS_GET_VERSION_DYNP_40 over the run's RFC destination where its allow list holds the module, one call per screen, no class; else, or with for_write, its header, containers, fields, flow logic and params by RPY_DYNPRO_READ inside one temporary class, only where the server allows temporary objects (--allow-workaround), which also selects the screen tables the SQL read did not give and reads the screens RFC refused. A route refused for one table leaves the others read. action write: one screen in the shape read answers it (program, screen, header, containers, fields, flow_logic, params) is written by RPY_DYNPRO_INSERT inside a temporary class, only where the server allows temporary objects: a screen number the program does not have yet creates the screen, one it has is replaced; RPY_DYNPRO_INSERT takes and releases the screen's lock itself (RS_ACCESS_PERMISSION), records it in the transport request given (RS_CORR_INSERT; none for a local package), generates the screen (GENERATE DYNPRO) and commits; the same class then reads the screen back with RPY_DYNPRO_READ. SAP's refusal (its exception and message) is the run's error, as SAP gives it; nothing is retried. The class is created in the package and under the name the server gives (the server's prefix, RSC_ or WSC_ and 8 hex digits), runs as the user, its result read from its console output, and is deleted at the end, also when a step failed.",
 *   "properties": {
 *     "action": {"type": "string", "enum": ["read", "write"], "description": "read: read screens; write: write one screen."},
 *     "programs": {"type": "array", "items": {"type": "string"}, "description": "read: the programs whose screens are read: a report, a module pool, or a function group's main program (SAPL and the group's name)."},
 *     "screens": {"type": "array", "items": {"type": "string"}, "description": "read: the screen numbers to read of each program, up to four digits each (absent: every screen of each program)."},
 *     "for_write": {"type": "boolean", "description": "read: read by the temporary class alone, whole, in the shape action write takes."},
 *     "screen": {"type": "object", "description": "write: the screen, as read with for_write answers it in data: program, screen (its number), header (RPY_DYHEAD's components in lower case: language, descript, type, nextscreen, lines, columns, …), containers and fields (DYCATT and DYFATC rows, the same way), flow_logic (its source lines) and params where it has any; type, titles and field_texts are not written: SAP takes them from the header and the fields.", "properties": {"program": {"type": "string"}, "screen": {"type": "string"}, "header": {"type": "object"}, "containers": {"type": "array", "items": {"type": "object"}}, "fields": {"type": "array", "items": {"type": "object"}}, "flow_logic": {"type": "array", "items": {"type": "string"}}, "params": {"type": "array", "items": {"type": "object"}}}, "required": ["program", "screen", "header", "containers", "fields", "flow_logic"]},
 *     "transport": {"type": "string", "description": "write: the transport request the change is recorded in, where the program's package needs one."}
 *   },
 *   "required": ["action"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. read: summary — unread first, only where something was not read: each { what, why, how? }: what was not read (of every screen, or of the screens it names), why, and the option that opens a route; then routes, those that gave something, and screens, each { program, screen, type, field_texts, fields?, elements?, flow_lines?, routes } (field_texts the number of texts, fields and flow_lines where the class read them, routes those that gave it something: sql, rfc, temporary-class), absent: each program, or program and screen, asked for with no screen found, and class_name, deleted and delete_failed? where a temporary class was created: deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name. data — each screen { program, screen, type, size?, titles, field_texts, header?, containers?, fields?, elements?, flow_logic?, params?, unread? }: its type (N normal, M modal dialog box, I subscreen, S selection screen; from D020S, else from the header), its size from D020S, each value named — size.defined { lines, columns } the size the screen's attributes set (the header's lines and columns), size.used { lines, columns } the area its elements occupy —, its titles and its field texts by language ({ E: text } and { FIELD: { E: text } }), and, where the class read it, RPY_DYNPRO_READ's header, containers and fields (each with SAP's component names in lower case, a component left out where it is initial) and the flow logic as its source lines; read over RFC, in place of header, containers and fields, elements: each { type (SAP's word: TEXT, I/O, PUSH, CHECK, RADIO, CHTXT and RDTXT the text of a check box and of a radio button, FRAME, OK, TABLE, TBSTR, SUBSC, CUCTR), name, text, line, column, length, format, input?, required?, output?, from_dictionary?, function_code?, group1? to group4? (SCREEN-GROUP1 to GROUP4), in? (its table control or tabstrip), step_loop? }; params where the screen has any; unread says why one screen's header, fields and flow logic were not read. write: summary { routes (temporary-class-write), written: { program, screen, created }, transport?, generated, fields, flow_lines, class_name, deleted, delete_failed? }: created true where the screen was new; data — the screen as SAP holds it after the write, read back by RPY_DYNPRO_READ in the read's shape, without titles and field texts.",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "array"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads the screens of programs — titles, element texts, header, elements, flow logic — and writes one screen, generated.
 * @calls [HandlerGetData]
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @rfc [SVRS_GET_VERSION_DYNP_40]
 * @route sql: tool HandlerGetData; when read: the screens, their types, titles and element texts
 * @route sql+rfc: tool HandlerGetData, rfc SVRS_GET_VERSION_DYNP_40; when read: the elements and the flow logic
 * @route temporary-class: temporary-class; when read for a write, or where RFC left it open: the header, containers, elements, flow logic and params, and the screen tables the SQL read left open
 * @route temporary-class-write: temporary-class writes; when write: one screen written, generated and read back
 * @kind onprem
 * @tables D020S, D020T, D021T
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

/** Whether `text` is a component name of SAP's screen structures: letters, digits and `_`, a letter first. */
function componentName(text) {
  if (text === '' || text.length > 30) return false;
  for (const [at, character] of [...text].entries()) {
    const letter = (character >= 'A' && character <= 'Z') || (character >= 'a' && character <= 'z');
    const digit = character >= '0' && character <= '9';
    if (at === 0 ? !letter : !letter && !digit && character !== '_') return false;
  }
  return true;
}

/** A program name of the request, upper case, or the error naming `where`. */
function programOf(each, where) {
  const name = String(each ?? '').trim().toUpperCase();
  if (!plainName(name, 40)) throw new Error(`${where} must be a program name: letters, digits, _ and /, at most 40`);
  return name;
}

/** A screen number of the request, four digits, or the error naming `where`. */
function numberOf(each, where) {
  const number = String(each ?? '').trim();
  if (!screenNumber(number)) throw new Error(`${where} must be a screen number: one to four digits`);
  return number.padStart(4, '0');
}

const action = args.action;
if (action !== 'read' && action !== 'write') throw new Error('action must be read or write');

/** Where and under which name a temporary class may be created: the server's rule (`mcp.temporaryObjects`). */
const temporary = mcp.temporaryObjects;

const parallel = mcp.parallelCalls;

/** How each route is opened, as an unread fact says it. */
const HOW = {
  sql: 'start the server with --enable-data-tools (and, where restrictions.allowed-tables is set, allow D020S, D020T and D021T)',
  // The server says why it allows none (`mcp.temporaryObjects.refused`): on ABAP Cloud no start option opens a class.
  temporary:
    temporary.refused === 'abap-cloud'
      ? 'none on ABAP Cloud: --allow-workaround does not open a temporary class there'
      : 'start the server with --allow-workaround',
};

/** Why the class route is not there, in words: ABAP Cloud's, or the server's permission. */
const NO_CLASS = `a temporary class is the one way to RPY_DYNPRO_READ and RPY_DYNPRO_INSERT, which are not RFC-enabled, and ${
  temporary.refused === 'abap-cloud' ? 'ABAP Cloud has no local package for one' : 'the server allows no temporary objects'
}`;

// ---- the RFC read ----------------------------------------------------------------

/** The RFC-enabled module that reads a screen: version 00000 is the active one. */
const RFC_READER = 'SVRS_GET_VERSION_DYNP_40';

/** Whether the run's RFC destination may call it. */
const overRfc = mcp.rfc.connected && mcp.rfc.modules.includes(RFC_READER);

/** A byte field of an RFC row, as a number: the high byte first. */
function byteNumber(value) {
  const bytes = atob(value?.$base64 ?? '');
  let number = 0;
  for (let at = 0; at < bytes.length; at += 1) number = number * 256 + bytes.charCodeAt(at);
  return number;
}

/** The kinds of D021S-FILL that hold others: subscreen area, table control, tabstrip, custom control. */
const HOLDERS = ['B', 'T', 'I', 'U'];

/**
 * The elements of a screen from its D021S rows, as SAP decodes them in
 * RPY_DYNPRO_CVT_INTO_EXTFORMAT (includes LSIFPF12, MSEUSBIT): `type` is
 * SAP's own word (D021SE-FTYPE: TEXT, I/O, PUSH, CHECK and its text CHTXT,
 * RADIO and RDTXT, FRAME, OK, TABLE, TBSTR, SUBSC, CUCTR); a flag is there
 * where it is set. `in` names the table control or tabstrip the element
 * stands in, `step_loop` says it stands in a step loop.
 */
function elementsOf(rows) {
  const text = (value) => String(value ?? '').trimEnd();
  const held = (row) => row.LTYP === 'T' || row.LTYP === 'I';
  return rows.map((row) => {
    const flag = (field, bit) => Math.floor(byteNumber(row[field]) / bit) % 2 === 1;
    const loop = byteNumber(row.LANF);
    const ok = row.LTYP === 'O';
    const holder = HOLDERS.includes(row.FILL);
    const more = String(row.RES1 ?? '');
    const required = flag('FLG3', 0x20);
    const input = !holder && (required || more.slice(253, 254).trim() !== '' || (!flag('FMB1', 0x20) && !flag('FMB1', 0x10)));
    const button = ['A', 'C', 'P'].includes(row.FILL) || (text(row.FILL) === '' && more.slice(1, 2).trim() !== '');
    const fcode = button ? more.slice(168, 188).trim() : '';
    const groups = [1, 2, 3, 4].map((at) => [`group${at}`, text(row[`GRP${at}`])]).filter(([, group]) => group !== '');
    const parent = held(row) ? rows.find((other) => other.FILL === row.LTYP && byteNumber(other.LANF) === loop) : undefined;
    return {
      type: text(row.FTYPE),
      name: text(row.FNAM),
      text: text(row.STXT),
      ...(ok ? {} : { line: byteNumber(row.LINE), column: byteNumber(row.COLN) - (held(row) && !holder ? 0 : 1) }),
      length: byteNumber(row.LENG),
      ...(holder ? {} : { format: text(row.TYPE) || 'CHAR' }),
      ...(input ? { input: true } : {}),
      ...(required ? { required: true } : {}),
      ...(!holder && flag('FLG1', 0x80) && flag('FLG3', 0x80) ? { output: true } : {}),
      ...(!holder && flag('FLG1', 0x20) ? { from_dictionary: true } : {}),
      ...(fcode === '' ? {} : { function_code: fcode }),
      ...Object.fromEntries(groups),
      ...(parent === undefined ? {} : { in: text(parent.FNAM) }),
      ...(loop !== 0 && !ok && !holder && !held(row) ? { step_loop: true } : {}),
    };
  });
}

/** A screen's elements and flow logic read over RFC, or `refused` with SAP's words. */
async function screenByRfc(program, number) {
  let given;
  try {
    given = await mcp.rfcCall(RFC_READER, { OBJECT_NAME: `${program.padEnd(40)}${number}`, VERSNO: '00000' });
  } catch (error) {
    return { refused: `${RFC_READER}: ${wordsOf(error)}` };
  }
  return { elements: elementsOf(given.D021S_TAB ?? []), flow: (given.D022S_TAB ?? []).map((line) => String(line.LINE ?? '').trimEnd()) };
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

/** `text` as an ABAP string literal in pieces of at most 60 characters joined by &&, each on a line of its own after `indent`. */
function stringLiteral(text, indent) {
  const value = String(text);
  if (value === '') return '``';
  const pieces = [];
  for (let at = 0; at < value.length; at += 60) pieces.push(`\`${value.slice(at, at + 60).split('`').join('``')}\``);
  return pieces.join(`\n${indent}&& `);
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
    return { failed: `the temporary class failed: ${wordsOf(failure)}${left}`, helper };
  }
  return { output, helper };
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RSC:';

/** RPY_DYNPRO_READ's exceptions, by sy-subrc. */
const READ_REFUSALS = {
  1: 'RPY_DYNPRO_READ raised CANCELLED',
  2: 'RPY_DYNPRO_READ raised NOT_FOUND: no such screen',
  3: 'RPY_DYNPRO_READ raised PERMISSION_ERROR: no authorization',
  4: 'RPY_DYNPRO_READ raised OTHERS',
};

/** The class's methods shared by read and write: `dump` writes a row's elementary components that hold a value; `read_screen` reads one screen with RPY_DYNPRO_READ and dumps it. */
const SHARED_DEFINITIONS = [
  '    METHODS dump IMPORTING tag TYPE string row TYPE any.',
  '    METHODS read_screen IMPORTING program TYPE d020s-prog number TYPE d020s-dnum kind TYPE d020s-type.',
  '    DATA out TYPE REF TO if_oo_adt_classrun_out.',
];

const SHARED_METHODS = [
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
  '  METHOD read_screen.',
  '    DATA header TYPE rpy_dyhead.',
  '    DATA containers TYPE dycatt_tab.',
  '    DATA fields TYPE dyfatc_tab.',
  '    DATA flow TYPE STANDARD TABLE OF rpy_dyflow WITH DEFAULT KEY.',
  '    DATA params TYPE STANDARD TABLE OF rpy_dypara WITH DEFAULT KEY.',
  "    CALL FUNCTION 'RPY_DYNPRO_READ'",
  '      EXPORTING progname = program dynnr = number',
  '      IMPORTING header = header',
  '      TABLES containers = containers fields_to_containers = fields flow_logic = flow params = params',
  '      EXCEPTIONS cancelled = 1 not_found = 2 permission_error = 3 OTHERS = 4.',
  '    DATA(subrc) = sy-subrc.',
  `    out->write( |${MARK}S{ subrc };{ program };{ number };{ kind }| ).`,
  '    IF subrc <> 0.',
  '      RETURN.',
  '    ENDIF.',
  '    dump( tag = `H` row = header ).',
  '    LOOP AT containers INTO DATA(container).',
  '      dump( tag = `C` row = container ).',
  '    ENDLOOP.',
  '    LOOP AT fields INTO DATA(field).',
  '      dump( tag = `F` row = field ).',
  '    ENDLOOP.',
  '    LOOP AT flow INTO DATA(line).',
  `      out->write( |${MARK}L{ line-line }| ).`,
  '    ENDLOOP.',
  '    LOOP AT params INTO DATA(param).',
  '      dump( tag = `P` row = param ).',
  '    ENDLOOP.',
  '  ENDMETHOD.',
];

/**
 * What the class wrote: its screens by their key (`<program> <screen>`),
 * each `{ header, containers, fields, flow, params }` or `{ unread }`; the
 * list rows (D020S), title rows and field text rows it selected; for a
 * write, its outcome (`W`, `M`, `U`, `E` lines). No end mark is an error.
 */
function readOutput(output) {
  const read = new Map();
  const listed = [];
  const titles = [];
  const texts = [];
  const write = { unknown: [] };
  const sizes = new Map();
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
      current = subrc === '0' ? { containers: [], fields: [], flow: [], params: [] } : { unread: `the header, containers, fields and flow logic: ${READ_REFUSALS[Number(subrc)] ?? `RPY_DYNPRO_READ answered sy-subrc ${subrc}`}` };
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
    } else if (tag === 'Z') {
      sizes.set(`${field(0)} ${field(1)}`, { NOLI: field(2), NOCO: field(3), BZMX: field(4), BZBR: field(5) });
    } else if (tag === 'T') {
      titles.push({ PROG: field(0), DYNR: field(1), LANG: field(2), DTXT: from(3) });
    } else if (tag === 'X') {
      texts.push({ PROG: field(0), DYNR: field(1), LANG: field(2), FLDN: field(3), DTXT: from(4) });
    } else if (tag === 'E') {
      write.existed = field(0) === 'X';
    } else if (tag === 'U') {
      write.unknown.push(`${field(0)} ${field(1)}`);
    } else if (tag === 'W') {
      write.subrc = field(0);
    } else if (tag === 'M') {
      write.message = { id: field(0), number: field(1), text: from(2) };
    }
  }
  if (!ended) throw new Error('the temporary class wrote no end mark: its output is incomplete');
  for (const row of listed) Object.assign(row, sizes.get(`${row.PROG} ${row.DNUM}`) ?? {});
  return { read, listed, titles, texts, write };
}

/**
 * A screen's size as D020S holds it, each value named: `defined` the size
 * the screen's attributes set (NOLI lines, NOCO columns: the header's
 * `lines` and `columns`), `used` the area its elements occupy (BZMX lines,
 * BZBR columns); `{}` where the row carries neither (the list read by the
 * class gives them on its Z lines).
 */
function sizeOf(row) {
  const number = (name) => {
    const text = cell(row, name).trim();
    return text === '' ? undefined : Number(text);
  };
  const defined = { lines: number('NOLI'), columns: number('NOCO') };
  const used = { lines: number('BZMX'), columns: number('BZBR') };
  const given = (pair) => pair.lines !== undefined && pair.columns !== undefined;
  if (!given(defined) && !given(used)) return {};
  return { size: { ...(given(defined) ? { defined } : {}), ...(given(used) ? { used } : {}) } };
}

/**
 * The screens as answered, from the list rows (D020S), the title rows
 * (D020T) and the field text rows (D021T), and where the class read them,
 * its screens by their key; ordered by program as `order` names them, then
 * by screen number.
 */
function screensOf(listed, titleRows, textRows, read, order) {
  const byScreen = (rows) => {
    const grouped = new Map();
    for (const row of rows) {
      const key = `${cell(row, 'PROG')} ${cell(row, 'DYNR')}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(row);
    }
    return grouped;
  };
  const titles = byScreen(titleRows);
  const texts = byScreen(textRows);
  const screens = listed.map((row) => {
    const program = cell(row, 'PROG');
    const screen = cell(row, 'DNUM');
    const key = `${program} ${screen}`;
    const answer = { program, screen, type: cell(row, 'TYPE'), ...sizeOf(row), titles: {}, field_texts: {} };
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
    // D020S holds a blank for a normal screen, and the RFC read gives no other word for it.
    if (found.elements !== undefined) return { ...answer, type: answer.type === '' ? 'N' : answer.type, elements: found.elements, flow_logic: found.flow };
    const header = { ...(found.header ?? {}) };
    delete header.program;
    delete header.screen;
    return {
      ...answer,
      // D020S holds a blank for a normal screen: the header's type is the screen's.
      type: answer.type === '' ? String(header.type ?? '') : answer.type,
      header,
      containers: found.containers,
      fields: found.fields,
      flow_logic: found.flow,
      ...(found.params.length === 0 ? {} : { params: found.params }),
    };
  });
  const rank = (program) => order.indexOf(program);
  return screens.sort((first, second) => rank(first.program) - rank(second.program) || first.screen.localeCompare(second.screen));
}

// ---- read ---------------------------------------------------------------------

const LIST = 'SELECT prog, dnum, type, noli, noco, bzmx, bzbr FROM d020s';
const TITLES = 'SELECT prog, dynr, lang, dtxt FROM d020t';
const TEXTS = 'SELECT prog, dynr, lang, fldn, dtxt FROM d021t';

/** The read: the screens by SQL and by the class, each for what the other leaves. */
async function readScreens() {
  const programs = [];
  for (const [at, each] of (args.programs ?? []).entries()) {
    const name = programOf(each, `programs[${at}]`);
    if (!programs.includes(name)) programs.push(name);
  }
  if (programs.length === 0) throw new Error('read: programs must name a program, at least one');
  const numbers = [];
  for (const [at, each] of (args.screens ?? []).entries()) {
    const number = numberOf(each, `screens[${at}]`);
    if (!numbers.includes(number)) numbers.push(number);
  }

  /** The condition on a screen table, as its parts, each a line of its own in the class: `column` is the table's column of the screen number. */
  const conditionParts = (column) => {
    const list = (values) => values.map((value, at) => `${literal(value)}${at === values.length - 1 ? '' : ','}`);
    const parts = ['prog IN (', ...list(programs), ')'];
    return numbers.length === 0 ? parts : [...parts, `AND ${column} IN (`, ...list(numbers), ')'];
  };

  // Route 1: the screen tables by SQL, side by side.
  const where = (column) => conditionParts(column).join(' ');
  const per = programs.length * Math.max(numbers.length, 20);
  const [listRead, titleRead, textRead] = await Promise.all([
    sqlRows(`${LIST} WHERE ${where('dnum')}`, per, 0, 'the screens (D020S)'),
    sqlRows(`${TITLES} WHERE ${where('dynr')}`, per * 2, 1 % parallel, 'the screen titles (D020T)'),
    sqlRows(`${TEXTS} WHERE ${where('dynr')}`, per * 20, 2 % parallel, 'the field texts (D021T)'),
  ]);
  const unread = [];
  const tableGap = (read, what) => {
    if (read.incomplete !== undefined) unread.push({ what: `part of ${what}`, why: read.incomplete });
  };
  tableGap(listRead, 'the screens');
  tableGap(titleRead, 'the titles');
  tableGap(textRead, 'the field texts');

  // Route 2: one class for the details, and for each table the SQL read did not give.
  let listed = listRead.rows;
  let titles = titleRead.rows;
  let texts = textRead.rows;
  let read;
  let helper = {};
  // The screens whose elements and flow logic the class reads: those the RFC read did not give.
  let open = listed;
  const byRfc = new Map();
  const rfcRefused = new Map();
  if (overRfc && args.for_write !== true && listed !== undefined) {
    for (const row of listed) {
      const key = `${cell(row, 'PROG')} ${cell(row, 'DNUM')}`;
      const found = await screenByRfc(cell(row, 'PROG'), cell(row, 'DNUM'));
      if (found.refused === undefined) byRfc.set(key, found);
      else rfcRefused.set(key, found.refused);
    }
    open = listed.filter((row) => rfcRefused.has(`${cell(row, 'PROG')} ${cell(row, 'DNUM')}`));
  }
  const tablesOpen = listed !== undefined && listed.length > 0 && (titles === undefined || texts === undefined);
  const wanted = open === undefined || open.length > 0 || tablesOpen;
  if (temporary.allowed && wanted) {
    const name = className('RSC');
    const ofClass = `the header, containers, fields and flow logic of ${byRfc.size === 0 ? 'every screen' : 'each screen the RFC read refused'}`;
    const lower = name.toLowerCase();
    const whereLines = (column) => conditionParts(column).map((part) => `        ${part}`);
    const fill = [];
    if (listed === undefined) {
      fill.push(
        `    ${LIST}`,
        '      WHERE',
        ...whereLines('dnum'),
        '      INTO CORRESPONDING FIELDS OF TABLE @screens.',
        '    LOOP AT screens INTO DATA(sized).',
        `      out->write( |${MARK}Z{ sized-prog };{ sized-dnum };{ sized-noli };{ sized-noco };{ sized-bzmx };{ sized-bzbr }| ).`,
        '    ENDLOOP.',
      );
    } else {
      fill.push(...open.map((row) => `    APPEND VALUE #( prog = ${literal(cell(row, 'PROG'))} dnum = ${literal(cell(row, 'DNUM'))} type = ${literal(cell(row, 'TYPE'))} ) TO screens.`));
    }
    if (titles === undefined) {
      fill.push(`    ${TITLES}`, '      WHERE', ...whereLines('dynr'), '      INTO TABLE @DATA(titles).', '    LOOP AT titles INTO DATA(title).', `      out->write( |${MARK}T{ title-prog };{ title-dynr };{ title-lang };{ title-dtxt }| ).`, '    ENDLOOP.');
    }
    if (texts === undefined) {
      fill.push(`    ${TEXTS}`, '      WHERE', ...whereLines('dynr'), '      INTO TABLE @DATA(texts).', '    LOOP AT texts INTO DATA(text).', `      out->write( |${MARK}X{ text-prog };{ text-dynr };{ text-lang };{ text-fldn };{ text-dtxt }| ).`, '    ENDLOOP.');
    }
    const source = [
      `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
      '  PUBLIC SECTION.',
      '    INTERFACES if_oo_adt_classrun.',
      '  PRIVATE SECTION.',
      ...SHARED_DEFINITIONS,
      'ENDCLASS.',
      '',
      `CLASS ${lower} IMPLEMENTATION.`,
      ...SHARED_METHODS,
      '',
      '  METHOD if_oo_adt_classrun~main.',
      '    me->out = out.',
      '    DATA screens TYPE STANDARD TABLE OF d020s WITH DEFAULT KEY.',
      ...fill,
      '    LOOP AT screens INTO DATA(screen).',
      '      read_screen( program = screen-prog number = screen-dnum kind = screen-type ).',
      '    ENDLOOP.',
      `    out->write( |${MARK}END| ).`,
      '  ENDMETHOD.',
      'ENDCLASS.',
    ].join('\n');
    const ran = await inClass(name, source, 'Temporary: reads screens');
    helper = ran.helper;
    if (ran.failed !== undefined) {
      unread.push({ what: ofClass, why: ran.failed });
    } else {
      let result;
      try {
        result = readOutput(ran.output);
      } catch (error) {
        const left = ran.helper.deleted ? `the temporary class ${name} was deleted` : `the temporary class ${name} could not be deleted: ${ran.helper.delete_failed}`;
        unread.push({ what: ofClass, why: `${wordsOf(error)}; ${left}` });
      }
      if (result !== undefined) {
        read = result.read;
        if (listed === undefined) listed = result.listed;
        if (titles === undefined) titles = result.titles;
        if (texts === undefined) texts = result.texts;
      }
    }
  } else if (open === undefined || (open.length > 0 && rfcRefused.size === 0)) {
    unread.push({ what: 'the header, containers, fields and flow logic of every screen', why: NO_CLASS, how: HOW.temporary });
  }
  if (byRfc.size > 0) read = new Map([...(read ?? []), ...byRfc]);
  for (const [key, why] of rfcRefused) {
    if (read?.get(key)?.fields === undefined) unread.push({ what: `the elements and flow logic of ${key}`, why });
  }
  const refused = (what, sqlRead) => ({ what, why: `${SQL_TOOL}: ${sqlRead.refused}`, ...(temporary.allowed ? {} : { how: HOW.sql }) });
  if (listed === undefined) {
    unread.unshift(refused('the screens: their list, types, titles and field texts', listRead));
    return { summary: { unread, routes: [], screens: [], ...helper }, data: [] };
  }
  if (titles === undefined) unread.unshift(refused('the titles of every screen', titleRead));
  if (texts === undefined) unread.unshift(refused('the field texts of every screen', textRead));

  const screens = screensOf(listed, titles ?? [], texts ?? [], read, programs);
  for (const screen of screens) {
    if (screen.unread !== undefined) unread.push({ what: `the header, containers, fields and flow logic of ${screen.program} ${screen.screen}`, why: screen.unread });
  }
  const absent = [];
  if (listRead.incomplete === undefined) {
    for (const program of programs) {
      const found = screens.filter((screen) => screen.program === program);
      if (found.length === 0) absent.push(program);
      else for (const number of numbers) if (!found.some((screen) => screen.screen === number)) absent.push(`${program} ${number}`);
    }
  }
  const sqlGave = listRead.rows !== undefined;
  const summaryScreens = screens.map((screen) => ({
    program: screen.program,
    screen: screen.screen,
    type: screen.type,
    field_texts: Object.keys(screen.field_texts).length,
    ...(screen.fields === undefined ? {} : { fields: screen.fields.length, flow_lines: screen.flow_logic.length }),
    ...(screen.elements === undefined ? {} : { elements: screen.elements.length, flow_lines: screen.flow_logic.length }),
    routes: [...(sqlGave ? ['sql'] : []), ...(screen.elements === undefined ? [] : ['rfc']), ...(screen.fields !== undefined || !sqlGave ? ['temporary-class'] : [])],
  }));
  return {
    summary: {
      ...(unread.length > 0 ? { unread } : {}),
      routes: [...new Set(summaryScreens.flatMap((screen) => screen.routes))],
      screens: summaryScreens,
      ...(absent.length > 0 ? { absent } : {}),
      ...helper,
    },
    data: screens,
  };
}

// ---- write --------------------------------------------------------------------

/** RPY_DYNPRO_INSERT's exceptions, by sy-subrc. */
const INSERT_EXCEPTIONS = {
  1: 'CANCELLED',
  2: 'ALREADY_EXISTS',
  3: 'PROGRAM_NOT_EXISTS',
  4: 'NOT_EXECUTED',
  5: 'MISSING_REQUIRED_FIELD',
  6: 'ILLEGAL_FIELD_VALUE',
  7: 'FIELD_NOT_ALLOWED',
  8: 'NOT_GENERATED',
  9: 'ILLEGAL_FIELD_POSITION',
  10: 'OTHERS',
};

/** The components of one row of the screen (`what` names it), each `[NAME, value]`, or the error naming the row. */
function componentsOf(row, what) {
  if (row === null || typeof row !== 'object' || Array.isArray(row)) throw new Error(`write: ${what} must be an object of components`);
  const components = [];
  for (const [name, value] of Object.entries(row)) {
    if (!componentName(name)) throw new Error(`write: ${what} names ${JSON.stringify(name)}, which is no component name`);
    if (typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value)) && typeof value !== 'boolean') {
      throw new Error(`write: ${what}.${name} must be a text, a number or a boolean`);
    }
    const text = value === true ? 'X' : value === false ? '' : String(value);
    components.push([name.toUpperCase(), text]);
  }
  return components;
}

/** The rows of a list of the screen (`what` names it), or the error naming it. */
function rowsOf(list, what) {
  if (!Array.isArray(list)) throw new Error(`write: ${what} must be a list`);
  return list.map((row, at) => componentsOf(row, `${what}[${at}]`));
}

/** The write: one screen inserted by RPY_DYNPRO_INSERT, generated, and read back. */
async function writeScreen() {
  const given = args.screen;
  if (given === null || typeof given !== 'object' || Array.isArray(given)) throw new Error('write: screen must be the screen, as read answers it');
  const program = programOf(given.program, 'screen.program');
  const number = numberOf(given.screen, 'screen.screen');
  // The header's program and screen are the screen's own.
  const header = componentsOf(given.header, 'screen.header').filter(([name]) => name !== 'PROGRAM' && name !== 'SCREEN');
  const containers = rowsOf(given.containers, 'screen.containers');
  const fields = rowsOf(given.fields, 'screen.fields');
  const params = given.params === undefined ? [] : rowsOf(given.params, 'screen.params');
  if (!Array.isArray(given.flow_logic) || given.flow_logic.some((line) => typeof line !== 'string')) throw new Error('write: screen.flow_logic must be its source lines, each a text');
  // A flow logic line is RPY_DYFLOW-LINE, 72 characters.
  const long = given.flow_logic.findIndex((line) => line.length > 72);
  if (long !== -1) throw new Error(`write: screen.flow_logic[${long}] is longer than a flow logic line takes (72 characters)`);
  let transport = '';
  if (args.transport !== undefined) {
    transport = String(args.transport).trim().toUpperCase();
    if (!plainName(transport, 20)) throw new Error('transport must be a transport request: letters and digits, at most 20');
  }
  if (!temporary.allowed) throw new Error(`write: ${NO_CLASS}; nothing was written (${HOW.temporary})`);

  const name = className('WSC');
  const lower = name.toLowerCase();
  const indent = '          ';
  const puts = (tag, target, components) => components.map(([component, value]) => `      put( EXPORTING tag = \`${tag}\` name = \`${component}\` value = ${stringLiteral(value, indent)} CHANGING row = ${target} ).`);
  const fill = [
    ...puts('H', 'header', [['PROGRAM', program], ['SCREEN', number], ...header]),
    ...containers.flatMap((row) => ['      APPEND INITIAL LINE TO containers ASSIGNING <container>.', ...puts('C', '<container>', row)]),
    ...fields.flatMap((row) => ['      APPEND INITIAL LINE TO fields ASSIGNING <field>.', ...puts('F', '<field>', row)]),
    ...params.flatMap((row) => ['      APPEND INITIAL LINE TO params ASSIGNING <param>.', ...puts('P', '<param>', row)]),
    ...given.flow_logic.map((line) => `      APPEND VALUE #( line = ${stringLiteral(line, indent)} ) TO flow.`),
  ];
  const source = [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    '  PRIVATE SECTION.',
    ...SHARED_DEFINITIONS,
    '    METHODS put IMPORTING tag TYPE string name TYPE string value TYPE string CHANGING row TYPE any.',
    '    DATA unknown TYPE abap_bool.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    ...SHARED_METHODS,
    '',
    '  METHOD put.',
    '    ASSIGN COMPONENT name OF STRUCTURE row TO FIELD-SYMBOL(<value>).',
    '    IF sy-subrc <> 0.',
    `      out->write( |${MARK}U{ tag };{ name }| ).`,
    '      unknown = abap_true.',
    '      RETURN.',
    '    ENDIF.',
    '    <value> = value.',
    '  ENDMETHOD.',
    '',
    '  METHOD if_oo_adt_classrun~main.',
    '    me->out = out.',
    '    DATA header TYPE rpy_dyhead.',
    '    DATA containers TYPE dycatt_tab.',
    '    DATA fields TYPE dyfatc_tab.',
    '    DATA flow TYPE STANDARD TABLE OF rpy_dyflow WITH DEFAULT KEY.',
    '    DATA params TYPE STANDARD TABLE OF rpy_dypara WITH DEFAULT KEY.',
    '    FIELD-SYMBOLS <container> LIKE LINE OF containers.',
    '    FIELD-SYMBOLS <field> LIKE LINE OF fields.',
    '    FIELD-SYMBOLS <param> LIKE LINE OF params.',
    '    DATA exists TYPE c LENGTH 1.',
    `    SELECT SINGLE @abap_true FROM d020s WHERE prog = ${literal(program)} AND dnum = ${literal(number)} INTO @exists.`,
    `    out->write( |${MARK}E{ exists }| ).`,
    ...fill,
    '    IF unknown = abap_false.',
    "      CALL FUNCTION 'RPY_DYNPRO_INSERT'",
    // An existing screen is replaced: its existence checks would refuse it (ALREADY_EXISTS).
    `        EXPORTING header = header suppress_exist_checks = exists corrnum = ${literal(transport)}`,
    '        TABLES containers = containers fields_to_containers = fields flow_logic = flow params = params',
    '        EXCEPTIONS cancelled = 1 already_exists = 2 program_not_exists = 3 not_executed = 4',
    '          missing_required_field = 5 illegal_field_value = 6 field_not_allowed = 7',
    '          not_generated = 8 illegal_field_position = 9 OTHERS = 10.',
    '      DATA(subrc) = sy-subrc.',
    `      out->write( |${MARK}W{ subrc }| ).`,
    '      IF subrc <> 0 AND sy-msgid IS NOT INITIAL.',
    "        MESSAGE ID sy-msgid TYPE 'S' NUMBER sy-msgno WITH sy-msgv1 sy-msgv2 sy-msgv3 sy-msgv4 INTO DATA(words).",
    `        out->write( |${MARK}M{ sy-msgid };{ sy-msgno };{ words }| ).`,
    '      ENDIF.',
    '      IF subrc = 0.',
    `        read_screen( program = ${literal(program)} number = ${literal(number)} kind = space ).`,
    '      ENDIF.',
    '    ENDIF.',
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
  const ran = await inClass(name, source, 'Temporary: writes a screen');
  if (ran.failed !== undefined) throw new Error(`write of ${program} ${number}: nothing was written: ${ran.failed}`);
  const left = ran.helper.deleted ? `the temporary class ${name} was deleted` : `the temporary class ${name} could not be deleted: ${ran.helper.delete_failed}`;
  let result;
  try {
    result = readOutput(ran.output);
  } catch (error) {
    throw new Error(`write of ${program} ${number}: ${wordsOf(error)}, whether it was written is not known: read the screen; ${left}`);
  }
  if (result.write.unknown.length > 0) {
    throw new Error(`write of ${program} ${number}: nothing was written: these components are none of SAP's screen structures (H header, C container, F field, P param): ${result.write.unknown.join(', ')}; ${left}`);
  }
  if (result.write.subrc !== '0') {
    const exception = INSERT_EXCEPTIONS[Number(result.write.subrc)] ?? `sy-subrc ${result.write.subrc}`;
    const message = result.write.message === undefined ? '' : `: ${result.write.message.id} ${result.write.message.number} ${result.write.message.text}`;
    throw new Error(`write of ${program} ${number}: RPY_DYNPRO_INSERT raised ${exception}${message}; ${left}`);
  }
  // The class reads the screen back with RPY_DYNPRO_READ alone: its titles and field texts are not read again.
  const screens = screensOf(result.listed, [], [], result.read, [program]).map(({ titles, field_texts, ...screen }) => screen);
  const back = screens[0];
  const summary = {
    routes: ['temporary-class-write'],
    written: { program, screen: number, created: result.write.existed !== true },
    ...(transport === '' ? {} : { transport }),
    generated: true,
    ...(back === undefined || back.unread !== undefined ? { unread: [{ what: 'the screen as SAP holds it after the write', why: back?.unread ?? 'the class read nothing back' }] } : { fields: back.fields.length, flow_lines: back.flow_logic.length }),
    ...ran.helper,
  };
  return { summary, data: screens };
}

return action === 'read' ? readScreens() : writeScreen();

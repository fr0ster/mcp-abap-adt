/**
 * @summary Reads application logs (SLG1), which no tool reads: the log
 * headers from the log table BALHDR, by log object, subobject, external
 * number (a * pattern), date and user, or by log number; then all their
 * messages with one call of BAPI_APPLICATIONLOG_GETDETAIL for the whole
 * list, inside a temporary helper class it creates in $TMP, runs and
 * deletes at the end, also when a step failed. The headers are read with
 * the SQL read where the server serves it (no class is created when no log
 * matches), else by the helper class itself.
 * @arg [lognumbers] string[] The log numbers, as SLG1 shows them (leading zeros may be left out).
 * @arg [object] string The log object.
 * @arg [subobject] string The log subobject, or a pattern with *.
 * @arg [external_id] string The external number, or a pattern with *.
 * @arg [from] string The earliest log date, YYYY-MM-DD.
 * @arg [to] string The latest log date, YYYY-MM-DD.
 * @arg [user] string The user who wrote the log.
 * @arg [language] string The one-letter SAP language key of the message texts (default the logon language).
 * @arg [package] string The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package).
 * @arg [transport] string The transport request for a package that is not local.
 * @returns { resources, next, route?, class_name?, deleted? }: the result is stored whole as one session resource, JSON { logs: [{ number, object, subobject, external_id, time, user, transaction, program, message_count, messages: [{ type, message, text }] }], route, class_name?, deleted? }: the logs found, each with its messages in order (the message type, the message as ID/number, its text); route is sql, sql+helper-class or helper-class; class_name is the helper class, deleted. The answer names that resource in resources with a line saying what it holds, and next says to read it with ReadResource; the route and the helper class are answered beside.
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
  const holds = `${result.logs.length} application logs, each with its header and its messages in order`;
  const answer = await mcp.call(
    'WriteResource',
    { kind: 'transfer', text: JSON.stringify(result), description: `read-application-logs / ${holds}`, mime_type: 'application/json' },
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

/** A date YYYY-MM-DD (or YYYYMMDD) as YYYYMMDD, or undefined when not given. */
function dateOf(value, where) {
  if (value === undefined) return undefined;
  const text = String(value).trim().split('-').join('');
  if (text.length !== 8 || ![...text].every((character) => character >= '0' && character <= '9')) {
    throw new Error(`${where} must be a date, YYYY-MM-DD`);
  }
  return text;
}

/** A text argument, checked for a literal of at most `most`, or undefined when not given. */
function textArg(name, most, upper) {
  if (args[name] === undefined) return undefined;
  const text = String(args[name]).trim();
  if (!literalText(text, most)) throw new Error(`${name} must be at most ${most} characters, no quote`);
  return upper ? text.toUpperCase() : text;
}

const numbers = [];
for (const [at, each] of (args.lognumbers ?? []).entries()) {
  const text = String(each ?? '').trim();
  if (text === '' || text.length > 20 || ![...text].every((character) => character >= '0' && character <= '9')) {
    throw new Error(`lognumbers[${at}] must be a log number: digits, at most 20`);
  }
  numbers.push(text.padStart(20, '0'));
}
const object = textArg('object', 20, true);
const subobject = textArg('subobject', 20, true);
const externalId = textArg('external_id', 100, false);
const from = dateOf(args.from, 'from');
const to = dateOf(args.to, 'to');
const user = textArg('user', 12, true);
const language = textArg('language', 1, true);
if (numbers.length === 0 && object === undefined) throw new Error('give lognumbers or object');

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

// ---- the logs ------------------------------------------------------------------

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

/** `column = 'value'`, or `column LIKE 'pattern'` for a value with *. */
function equalOrLike(column, value) {
  return value.includes('*') ? `${column} LIKE '${value.split('*').join('%')}'` : `${column} = '${value}'`;
}

/**
 * The log table's condition, the same in the SQL read and in ABAP SQL, as
 * its parts: joined with blanks it is one condition, and in the helper
 * class each part is a line of its own, so no source line grows long.
 */
function conditionParts() {
  const parts = [];
  if (numbers.length > 0) {
    numbers.forEach((number, at) => {
      const open = at === 0 ? 'lognumber IN ( ' : '';
      const close = at === numbers.length - 1 ? ' )' : ',';
      parts.push(`${open}'${number}'${close}`);
    });
  }
  const and = () => (parts.length === 0 ? '' : 'AND ');
  if (object !== undefined) parts.push(`${and()}object = '${object}'`);
  if (subobject !== undefined) parts.push(`${and()}${equalOrLike('subobject', subobject)}`);
  if (externalId !== undefined) parts.push(`${and()}${equalOrLike('extnumber', externalId)}`);
  if (from !== undefined) parts.push(`${and()}aldate >= '${from}'`);
  if (to !== undefined) parts.push(`${and()}aldate <= '${to}'`);
  if (user !== undefined) parts.push(`${and()}aluser = '${user}'`);
  return parts;
}

const COLUMNS = 'lognumber, object, subobject, extnumber, aldate, altime, aluser, altcode, alprog, msg_cnt_al';

/** `YYYYMMDD` and `HHMMSS` as `YYYY-MM-DD HH:MM:SS`. */
function momentOf(date, time) {
  const day = String(date ?? '').trim();
  const clock = String(time ?? '').trim().padStart(6, '0');
  return `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)} ${clock.slice(0, 2)}:${clock.slice(2, 4)}:${clock.slice(4, 6)}`;
}

/** A log header from its fields as text. */
function logOf(number, logObject, sub, external, date, time, author, transaction, program, count) {
  return {
    number: String(number ?? '').trim(),
    object: String(logObject ?? '').trim(),
    subobject: String(sub ?? '').trim(),
    external_id: String(external ?? '').trimEnd(),
    time: momentOf(date, time),
    user: String(author ?? '').trim(),
    transaction: String(transaction ?? '').trim(),
    program: String(program ?? '').trim(),
    message_count: Number(String(count ?? '').trim() || '0'),
    messages: [],
  };
}

/** Whether a header matches the * patterns, beyond what LIKE matched (an _ matches any character there). */
function wanted(log) {
  if (subobject !== undefined && !matches(subobject, log.subobject)) return false;
  if (externalId !== undefined && !matches(externalId, log.external_id)) return false;
  return true;
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RAL:';

/**
 * The helper class: the logs `listed` (or, with none, those its own SELECT
 * of BALHDR finds, each written as an H line), all their messages read
 * with one call of BAPI_APPLICATIONLOG_GETDETAIL and written as M lines; a
 * message whose text the BAPI left empty is built from its class, number
 * and variables (MESSAGE … INTO).
 */
function helperSource(className, listed) {
  const lower = className.toLowerCase();
  const fill =
    listed === undefined
      ? [
          `    SELECT ${COLUMNS} FROM balhdr`,
          '      WHERE',
          ...conditionParts().map((part) => `        ${part}`),
          '      INTO CORRESPONDING FIELDS OF TABLE @headers.',
          '    LOOP AT headers INTO header.',
          `      out->write( |${MARK}H{ header-lognumber };{ header-aldate };{ header-altime };{ header-msg_cnt_al };{ header-aluser };{ header-object };{ header-subobject };{ header-altcode };{ header-alprog };{ header-extnumber }| ).`,
          '      APPEND VALUE #( lognumber = header-lognumber ) TO keys.',
          '    ENDLOOP.',
        ]
      : listed.map((log) => `    APPEND VALUE #( lognumber = '${log.number}' ) TO keys.`);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    '    DATA headers TYPE STANDARD TABLE OF balhdr WITH DEFAULT KEY.',
    '    DATA header TYPE balhdr.',
    '    DATA keys TYPE STANDARD TABLE OF bapialf WITH DEFAULT KEY.',
    '    DATA messages TYPE STANDARD TABLE OF bapialg WITH DEFAULT KEY.',
    '    DATA message TYPE bapialg.',
    '    DATA return TYPE bapiret2.',
    `    DATA language TYPE sy-langu VALUE '${language ?? ''}'.`,
    '    DATA text TYPE string.',
    ...fill,
    '    IF keys IS INITIAL.',
    `      out->write( |${MARK}END| ).`,
    '      RETURN.',
    '    ENDIF.',
    '    IF language IS INITIAL.',
    '      language = sy-langu.',
    '    ENDIF.',
    "    CALL FUNCTION 'BAPI_APPLICATIONLOG_GETDETAIL'",
    '      EXPORTING language = language',
    '      IMPORTING return = return',
    '      TABLES logkeys = keys logdata = messages.',
    "    IF return-type CA 'EA'.",
    `      out->write( |${MARK}R{ return-id }/{ return-number } { return-message }| ).`,
    '    ENDIF.',
    '    LOOP AT messages INTO message WHERE msgnumber IS NOT INITIAL.',
    '      text = message-message.',
    '      IF text IS INITIAL AND message-id IS NOT INITIAL.',
    '        MESSAGE ID message-id TYPE message-type NUMBER message-number',
    '          WITH message-message_v1 message-message_v2 message-message_v3 message-message_v4 INTO text.',
    '      ENDIF.',
    `      out->write( |${MARK}M{ message-lognumber };{ message-msgnumber };{ message-type };{ message-id };{ message-number };{ text }| ).`,
    '    ENDLOOP.',
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** The logs and their messages the class wrote, onto `listed` (or the H lines); no end mark is an error. */
function readOutput(output, listed) {
  const logs = listed === undefined ? [] : listed.map((log) => ({ ...log, messages: [] }));
  const byNumber = new Map(logs.map((log) => [log.number, log]));
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('H')) {
      const fields = rest.slice(1).split(';');
      const log = logOf(fields[0], fields[5], fields[6], fields.slice(9).join(';'), fields[1], fields[2], fields[4], fields[7], fields[8], fields[3]);
      logs.push(log);
      byNumber.set(log.number, log);
    } else if (rest.startsWith('R')) {
      throw new Error(`BAPI_APPLICATIONLOG_GETDETAIL refused: ${rest.slice(1).trim()}`);
    } else if (rest.startsWith('M')) {
      const fields = rest.slice(1).split(';');
      const log = byNumber.get(String(fields[0] ?? '').trim());
      if (log === undefined) continue;
      log.messages.push({
        number: Number(String(fields[1] ?? '').trim()),
        type: String(fields[2] ?? '').trim(),
        message: `${String(fields[3] ?? '').trim()}/${String(fields[4] ?? '').trim()}`,
        text: fields.slice(5).join(';').trimEnd(),
      });
    } else if (rest.startsWith('END')) {
      ended = true;
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  // In their order in the log; the serial number is SAP's, not part of the answer.
  for (const log of logs) {
    log.messages = log.messages.sort((first, second) => first.number - second.number).map(({ number, ...message }) => message);
  }
  return logs;
}

const rows = await sqlRows(`SELECT ${COLUMNS} FROM balhdr WHERE ${conditionParts().join(' ')}`, Math.max(numbers.length, 1), 0);
const className = helperName('RAL');
if (rows === undefined) {
  const logs = await inHelperClass(className, helperSource(className, undefined), 'Temporary: reads application logs', (output) => readOutput(output, undefined));
  return stored({ logs: logs.filter(wanted), route: 'helper-class', class_name: className, deleted: true });
}
const listed = rows
  .map((row) => logOf(cell(row, 'LOGNUMBER'), cell(row, 'OBJECT'), cell(row, 'SUBOBJECT'), cell(row, 'EXTNUMBER'), cell(row, 'ALDATE'), cell(row, 'ALTIME'), cell(row, 'ALUSER'), cell(row, 'ALTCODE'), cell(row, 'ALPROG'), cell(row, 'MSG_CNT_AL')))
  .filter(wanted);
if (listed.length === 0) return stored({ logs: [], route: 'sql' });
const logs = await inHelperClass(className, helperSource(className, listed), 'Temporary: reads application logs', (output) => readOutput(output, listed));
return stored({ logs, route: 'sql+helper-class', class_name: className, deleted: true });

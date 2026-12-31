/**
 * @script read-application-logs
 * @description Reads application logs (SLG1), which ADT does not serve, with their
 * messages; returns { summary, data }, the logs the data.
 * @input {
 *   "type": "object",
 *   "description": "Reads application logs (SLG1), which ADT does not serve: the log headers from the log table BALHDR, by log object, subobject, external number (a * pattern), date and user, or by log number; then all their messages with one call of BAPI_APPLICATIONLOG_GETDETAIL for the whole list, inside a temporary helper class, only where the server allows temporary objects (--allow-workaround; else it says so and creates nothing): created in the package and under the name the server gives, run and deleted at the end, also when a step failed. Where the run's RFC destination allows BAPI_APPLICATIONLOG_GETDETAIL, the messages are read with it directly, no class created. The headers are read with the SQL read where the server serves it (no class is created when no log matches), else by the helper class itself. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RAL_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there.",
 *   "properties": {
 *     "lognumbers": {"type": "array", "items": {"type": "string"}, "description": "The log numbers, as SLG1 shows them (leading zeros may be left out)."},
 *     "object": {"type": "string", "description": "The log object."},
 *     "subobject": {"type": "string", "description": "The log subobject, or a pattern with *; _ and % in it are themselves."},
 *     "external_id": {"type": "string", "description": "The external number, or a pattern with *; _ and % in it are themselves."},
 *     "from": {"type": "string", "description": "The earliest log date, YYYY-MM-DD."},
 *     "to": {"type": "string", "description": "The latest log date, YYYY-MM-DD."},
 *     "user": {"type": "string", "description": "The user who wrote the log."},
 *     "language": {"type": "string", "description": "The one-letter SAP language key of the message texts (default the logon language)."}
 *   },
 *   "anyOf": [{"required": ["lognumbers"]}, {"required": ["object"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "JSON { summary: { unread?, incomplete?, detail_refused?, routes, class_name?, deleted?, delete_failed?, logs }, data: [{ number, object, subobject, external_id, time, user, transaction, program, message_count, messages: [{ type, message, text, variables? }], unread? } or { number, missing }] }: the logs found, each with its messages in order (the message type, the message as ID/number, its text; variables, the message's four variables, where the module answered no text); unread says that fewer messages came than the log's header counts; a log asked for in lognumbers that was not found is { number, missing }; detail_refused is the refusal of BAPI_APPLICATIONLOG_GETDETAIL, the logs that came answered beside it; routes are those the logs were read by: sql their headers and, without a class, rfc their messages; temporary-class the rest; class_name is the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. logs in the summary is the number of entries in data; unread names, first, each entry that was not read or not whole, with why.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "routes": {"type": "array", "items": {"enum": ["sql", "rfc", "temporary-class"]}},
 *         "class_name": {"type": "string"},
 *         "deleted": {"type": "boolean"},
 *         "delete_failed": {"type": "string"},
 *         "incomplete": {"type": "array"},
 *         "detail_refused": {"type": "string"},
 *         "logs": {"type": "integer"}
 *       },
 *       "required": ["routes", "logs"]
 *     },
 *     "data": {"type": "array"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads application logs (SLG1) with their messages, by log number or by log object, subobject, external number, date and user.
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @calls [HandlerGetData]
 * @rfc [BAPI_APPLICATIONLOG_GETDETAIL]
 * @route sql+rfc: tool HandlerGetData, rfc BAPI_APPLICATIONLOG_GETDETAIL
 * @route sql+temporary-class: tool HandlerGetData, temporary-class
 * @route temporary-class: temporary-class
 * @kind onprem
 * @tables BALHDR
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its refusals name it. */
const SCRIPT = 'read-application-logs';

/**
 * The answer (the library README, "What a script answers"): `data`, each application log with its messages;
 * and `summary`: what was not read first —
 * `unread` names each entry not read, or not whole, with why —,
 * then the run's facts and the number of logs. The run places it by its size.
 */
function answerOf({ logs: data, incomplete, detail_refused, ...facts }) {
  const unread = data.flatMap((log) => {
    const why = log.missing ?? log.incomplete ?? log.unread;
    return why === undefined ? [] : [{ what: log.number, why }];
  });
  return {
    summary: {
      ...(unread.length === 0 ? {} : { unread }),
      ...(incomplete === undefined ? {} : { incomplete }),
      ...(detail_refused === undefined ? {} : { detail_refused }),
      ...facts,
      logs: data.length,
    },
    data,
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
  const number = text.padStart(20, '0');
  if (!numbers.includes(number)) numbers.push(number);
}
const object = textArg('object', 20, true);
const subobject = textArg('subobject', 20, true);
const externalId = textArg('external_id', 100, false);
const from = dateOf(args.from, 'from');
const to = dateOf(args.to, 'to');
const user = textArg('user', 12, true);
const language = textArg('language', 1, true);
if (numbers.length === 0 && object === undefined) throw new Error('give lognumbers or object');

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
 * as spacedText says why; `wanted` drops what that finds besides.
 */
function likePattern(column, value, bySql) {
  const sent = (character) => (bySql && (character === ' ' || character === '>') ? '_' : character);
  if (!value.includes('_') && !value.includes('%')) return `${column} LIKE ${literal([...value].map((character) => (character === '*' ? '%' : sent(character))).join(''))}`;
  const pattern = [...value].map((character) => (character === '*' ? '%' : '_%#'.includes(character) ? `#${character}` : sent(character)));
  return `${column} LIKE ${literal(pattern.join(''))} ESCAPE '#'`;
}

/** `column = 'value'`, or `column LIKE 'pattern'` for a value with *. */
function equalOrLike(column, value, bySql) {
  if (!value.includes('*') && quotable(value, bySql)) return `${column} = ${literal(value)}`;
  if (value.includes('*') || (bySql && value.includes('>'))) return likePattern(column, value, bySql);
  return `${column} = ${bySql ? spacedText(value) : literal(value)}`;
}

/**
 * The log table's condition, the same in the SQL read and in ABAP SQL, as
 * its parts: joined with blanks it is one condition, and in the helper
 * class each part is a line of its own, so no source line grows long.
 */
function conditionParts(bySql) {
  const parts = [];
  if (numbers.length > 0) {
    numbers.forEach((number, at) => {
      const open = at === 0 ? 'lognumber IN ( ' : '';
      const close = at === numbers.length - 1 ? ' )' : ',';
      parts.push(`${open}${literal(number)}${close}`);
    });
  }
  const and = () => (parts.length === 0 ? '' : 'AND ');
  if (object !== undefined) parts.push(`${and()}object = ${literal(object)}`);
  if (subobject !== undefined) parts.push(`${and()}${equalOrLike('subobject', subobject, bySql)}`);
  if (externalId !== undefined) parts.push(`${and()}${equalOrLike('extnumber', externalId, bySql)}`);
  if (from !== undefined) parts.push(`${and()}aldate >= ${literal(from)}`);
  if (to !== undefined) parts.push(`${and()}aldate <= ${literal(to)}`);
  if (user !== undefined) parts.push(`${and()}aluser = ${literal(user)}`);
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

/** Whether a header matches the * patterns, the same way on every route. */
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
          ...conditionParts(false).map((part) => `        ${part}`),
          '      INTO CORRESPONDING FIELDS OF TABLE @headers.',
          '    LOOP AT headers INTO header.',
          `      out->write( |${MARK}H{ header-lognumber };{ header-aldate };{ header-altime };{ header-msg_cnt_al };{ header-aluser };{ header-object };{ header-subobject };{ header-altcode };{ header-alprog };{ header-extnumber }| ).`,
          '      APPEND VALUE #( lognumber = header-lognumber ) TO keys.',
          '    ENDLOOP.',
        ]
      : listed.map((log) => `    APPEND VALUE #( lognumber = ${literal(log.number)} ) TO keys.`);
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
    `    DATA language TYPE sy-langu VALUE ${literal(language ?? '')}.`,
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

/**
 * The logs and their messages the class wrote, onto `listed` (or the H
 * lines), and the BAPI's refusal beside them; a log with fewer messages than
 * its header counts says so in `unread`. No end mark is an error.
 */
function readOutput(output, listed) {
  const logs = listed === undefined ? [] : listed.map((log) => ({ ...log, messages: [] }));
  const byNumber = new Map(logs.map((log) => [log.number, log]));
  let refused;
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
      refused = `BAPI_APPLICATIONLOG_GETDETAIL refused: ${rest.slice(1).trim()}`;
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
  return inOrder(logs, refused);
}

/** The logs with their messages in their order in the log, the serial number dropped; `unread` where fewer came than counted. */
function inOrder(logs, refused) {
  // In their order in the log; the serial number is SAP's, not part of the answer.
  for (const log of logs) {
    log.messages = log.messages.sort((first, second) => first.number - second.number).map(({ number, ...message }) => message);
    if (log.messages.length < log.message_count) log.unread = `its header counts ${log.message_count} messages, ${log.messages.length} were read`;
  }
  return { logs, refused };
}

/** The module that reads the messages of a list of logs, called over RFC where allowed. */
const DETAIL = 'BAPI_APPLICATIONLOG_GETDETAIL';

/**
 * The messages of the logs `listed`, with one call of the module over the
 * run's RFC conversation; the BAPI's refusal beside them. A message whose
 * text the BAPI left empty keeps its variables.
 */
async function messagesByRfc(listed) {
  const outputs = await mcp.rfcCall(DETAIL, {
    LOGKEYS: listed.map((log) => ({ LOGNUMBER: log.number })),
    ...(language === undefined ? {} : { LANGUAGE: language }),
  });
  const logs = listed.map((log) => ({ ...log, messages: [] }));
  const byNumber = new Map(logs.map((log) => [log.number, log]));
  const text = (value) => String(value ?? '').trim();
  for (const row of outputs.LOGDATA ?? []) {
    const number = Number(text(row.MSGNUMBER));
    const log = byNumber.get(text(row.LOGNUMBER));
    if (log === undefined || !(number > 0)) continue;
    const variables = [row.MESSAGE_V1, row.MESSAGE_V2, row.MESSAGE_V3, row.MESSAGE_V4].map(text);
    const words = String(row.MESSAGE ?? '').trimEnd();
    log.messages.push({
      number,
      type: text(row.TYPE),
      message: `${text(row.ID)}/${text(row.NUMBER)}`,
      text: words,
      ...(words === '' ? { variables } : {}),
    });
  }
  const answer = outputs.RETURN ?? {};
  const refused = 'EA'.includes(text(answer.TYPE)) && text(answer.TYPE) !== '' ? `${DETAIL} refused: ${text(answer.ID)}/${text(answer.NUMBER)} ${text(answer.MESSAGE)}` : undefined;
  return inOrder(logs, refused);
}

/** The logs found, and each log asked for by its number that was not, as missing. */
function withMissing(logs, incomplete) {
  const none = [object, subobject, externalId, from, to, user].every((each) => each === undefined) ? 'no such application log' : 'no such application log that meets the other conditions';
  const absent = numbers
    .filter((number) => !logs.some((log) => log.number === number))
    .map((number) => ({ number, missing: incomplete === undefined ? none : `not found, but ${incomplete}` }));
  return [...logs, ...absent];
}

/** The answer: the logs found and those missing, what was not read whole, the helper class. */
function answered(logs, refused, helper, routes, incomplete) {
  return answerOf({
    logs: withMissing(logs, incomplete),
    routes,
    ...(incomplete === undefined ? {} : { incomplete: [incomplete] }),
    ...(refused === undefined ? {} : { detail_refused: refused }),
    ...helper,
  });
}

const read = await sqlRows(fitted((how) => `SELECT ${COLUMNS} FROM balhdr WHERE ${conditionParts(how).join(' ')}`), Math.max(numbers.length, 1), 0, 'the log headers (BALHDR)');
const className = helperName('RAL');
if (read.refused !== undefined) {
  if (!temporary.allowed) throw lacking('the log headers (BALHDR)', ['the SQL read (HandlerGetData: start the server with --enable-data-tools)', HELPER_WAY]);
  const { result, helper } = await inHelperClass(className, helperSource(className, undefined), 'Temporary: reads application logs', (output) => readOutput(output, undefined));
  return answered(result.logs.filter(wanted), result.refused, helper, ['temporary-class']);
}
const listed = read.rows
  .map((row) => logOf(cell(row, 'LOGNUMBER'), cell(row, 'OBJECT'), cell(row, 'SUBOBJECT'), cell(row, 'EXTNUMBER'), cell(row, 'ALDATE'), cell(row, 'ALTIME'), cell(row, 'ALUSER'), cell(row, 'ALTCODE'), cell(row, 'ALPROG'), cell(row, 'MSG_CNT_AL')))
  .filter(wanted);
if (listed.length === 0) return answered([], undefined, {}, ['sql'], read.incomplete);
if (callable(DETAIL)) {
  const { logs, refused } = await messagesByRfc(listed);
  return answered(logs, refused, {}, ['sql', 'rfc'], read.incomplete);
}
if (!temporary.allowed) throw lacking('the messages of the logs', [`${DETAIL} over RFC (an RFC destination whose allow list holds it)`, HELPER_WAY]);
const { result, helper } = await inHelperClass(className, helperSource(className, listed), 'Temporary: reads application logs', (output) => readOutput(output, listed));
return answered(result.logs, result.refused, helper, ['sql', 'temporary-class'], read.incomplete);

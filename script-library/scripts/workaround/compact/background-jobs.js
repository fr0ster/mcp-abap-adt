/**
 * @script background-jobs
 * @description Background jobs (SM37), which ADT does not serve: lists jobs and reads their logs
 * from SAP's tables first and over RFC with the XBP interface for what the tables leave open, and
 * over RFC also reads, starts, stops, copies and deletes them; returns { summary, data }, what was
 * not read said first in the summary.
 * @input {
 *   "type": "object",
 *   "description": "Works with background jobs (SM37), which ADT does not serve. action names what is done. list, log and status go by the routes in this order, each only for what the ones before it did not give: the job table TBTCO by the SQL read where the server serves it (--enable-data-tools) — where it serves none (a release without the data preview), by RFC_READ_TABLE where the run's RFC destination allows it, one table per call, the rows joined here, its limits kept (a row it refuses as wider than 512 characters, DATA_BUFFER_EXCEEDED: the fields in parts, each the row's key and one field, joined on the key, a row a part lacks left out and named; a condition line of 72: the condition in lines) — the jobs by name (a * pattern), start date, user and status, or as named; each log from the job log table TBTCO names (JOBLOG DB<n>: TBTCJOBLOG<n>), its texts built from T100 as BP_JOBLOG_READ builds them, in language (default E); a log marked trivial (TRIV) has no stored line; status the STATUS of each job named. Then, over RFC through the XBP interface (BAPI_XBP_*, external user MCP-ABAP-ADT) where the run's RFC destination allows the module: the jobs by BAPI_XBP_JOB_SELECT where the SQL read is refused, and each log the tables do not give — a log in TemSe, a log whose table the SQL read refused, every log where the jobs came over RFC — by BAPI_XBP_JOB_JOBLOG_READ, its texts as SAP built them; the status where TBTCO is refused, by BAPI_XBP_JOB_STATUS_GET. A route refused for one job leaves the others read. The other actions go over RFC alone: read (BAPI_XBP_JOB_READ: header and steps), spool (BAPI_XBP_JOB_SPOOLLIST_READ_20), and the writing ones: create (BAPI_XBP_JOB_OPEN, BAPI_XBP_JOB_ADD_ABAP_STEP, BAPI_XBP_JOB_CLOSE: a scheduled job of one ABAP step; a job half made is deleted again), start (BAPI_XBP_JOB_START_IMMEDIATELY or BAPI_XBP_JOB_START_ASAP), abort (BAPI_XBP_JOB_ABORT), deschedule (BAPI_XBP_DESCHEDULE_JOB), delete (BAPI_XBP_JOB_DELETE), copy (BAPI_XBP_JOB_COPY). A system without the default XBP logon answers XM/028; with BAPI_XMI_LOGON and BAPI_XMI_LOGOFF both allowed the run logs on to XBP 3.0 once (BAPI_XMI_LOGON: EXTCOMPANY, EXTPRODUCT, INTERFACE XBP, VERSION 3.0), repeats that call and logs off at its end, also after a failure (BAPI_XMI_LOGOFF: INTERFACE XBP); else list, log and status name first, in unread, that reading jobs over XBP needs that logon and the two modules to allow, and read, spool and the writing actions fail with SAP's message and those words. Job control is not a development object: the server's set (ro or rw) does not bound it; the allow list does, module by module.",
 *   "properties": {
 *     "action": {"type": "string", "enum": ["list", "log", "read", "status", "spool", "create", "start", "abort", "deschedule", "delete", "copy"], "description": "What is done: list, log, read, status, spool read; create, start, abort, deschedule, delete, copy change jobs (RFC only)."},
 *     "jobs": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "count": {"type": "string"}}, "required": ["name", "count"]}, "description": "list, log, status: the jobs, each { name, count }: the job name and its job count, as SM37 shows them."},
 *     "name": {"type": "string", "description": "list, log: a job name, or a pattern with * for any characters (_ and % in it are themselves), every run of the matching jobs. read, spool, start, abort, deschedule, delete, copy: the job's name, with count. create: the new job's name."},
 *     "count": {"type": "string", "description": "read, spool, start, abort, deschedule, delete, copy: the job count, 8 digits."},
 *     "from": {"type": "string", "description": "list, log: the earliest start date, YYYY-MM-DD."},
 *     "to": {"type": "string", "description": "list, log: the latest start date, YYYY-MM-DD."},
 *     "user": {"type": "string", "description": "list, log: the user who scheduled the job. create: the user the step runs as (default: the logon user)."},
 *     "status": {"type": "string", "description": "list, log: the job status letters to keep: P scheduled, S released, Y ready, R active, F finished, A cancelled (for example FA)."},
 *     "step": {"type": "integer", "description": "spool: the step whose spool list is read. copy: the one step copied (default: all)."},
 *     "first_page": {"type": "integer", "description": "spool: the first page read."},
 *     "last_page": {"type": "integer", "description": "spool: the last page read."},
 *     "program": {"type": "string", "description": "create: the ABAP program the step runs."},
 *     "variant": {"type": "string", "description": "create: the program's variant."},
 *     "language": {"type": "string", "description": "log: the language of the texts built from T100 for a log read from its table, one letter (default E: a script cannot know the logon language; a log read over RFC has SAP's texts in the logon language). create: the step's language, one letter (default: the logon language)."},
 *     "job_class": {"type": "string", "enum": ["A", "B", "C"], "description": "create: the job class."},
 *     "target_server": {"type": "string", "description": "create, start: the application server the job runs on (default: any)."},
 *     "when": {"type": "string", "enum": ["immediately", "asap"], "description": "start: at once (BAPI_XBP_JOB_START_IMMEDIATELY, refused where no work process is free), or as soon as possible (BAPI_XBP_JOB_START_ASAP)."},
 *     "target_name": {"type": "string", "description": "copy: the copy's name (default: the job's)."}
 *   },
 *   "required": ["action"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: unread first, only where something was not read — each { what, jobs?, why, how? }: what was not read, the jobs it concerns (NAME COUNT), why, and how to get it (the option or the allow list entry that opens a route); then action; for list, log and status jobs (the number of jobs in data), statuses (how many of them in each status), absent (each job asked for by name and count that was not found, { name, count, why }), lines (log: the log lines in all) and language (log: the language of the texts built from T100); for read, spool and the writing actions job ({ name, count }), and steps (read), step and lines (spool), done, step (create) or copy (copy: the new job's { name, count }); routes, those that gave something, and by_route, each { route, gave, jobs? }: the route (sql; rfc-table where the server serves no SQL read; rfc for list and log; rfc-read for read, spool and status; rfc-write for the writing actions), what it gave and for how many jobs; logon where the run logged on to XBP (BAPI_XMI_LOGON) and off. data: list and log — each job { name, count, status?, started?, ended?, user?, client?, log?, empty?, log_unread? }: status, started, ended, user (who scheduled it) and client from TBTCO (by the SQL read or RFC_READ_TABLE) or BAPI_XBP_JOB_SELECT, absent only where unread names them; log (log) its lines, each { time, type, message, text, variables?, unread?, blank? } (time YYYY-MM-DD HH:MM:SS, message ID/number; a line naming no message is blank as SAP answers it; one whose text could not be built carries its variables and unread), empty where it has no stored line, log_unread why its log was not read; status — each job { name, count, status }; read — one { name, count, header, steps }, the header and each step as SAP gives them, their empty fields left out; spool — one { name, count, step, lines }; a writing action — none. Where SAP refuses read, spool or a writing action the run fails with SAP's message.",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "array"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Lists background jobs (SM37) and reads their logs; over RFC through XBP it also reads, starts, stops, copies and deletes them.
 * @calls [HandlerGetData]
 * @rfc [RFC_READ_TABLE]
 * @rfc [BAPI_XBP_JOB_SELECT]
 * @rfc [BAPI_XBP_JOB_JOBLOG_READ]
 * @rfc [BAPI_XBP_JOB_READ]
 * @rfc [BAPI_XBP_JOB_STATUS_GET]
 * @rfc [BAPI_XBP_JOB_SPOOLLIST_READ_20]
 * @rfc [BAPI_XBP_JOB_OPEN] writes
 * @rfc [BAPI_XBP_JOB_ADD_ABAP_STEP] writes
 * @rfc [BAPI_XBP_JOB_CLOSE] writes
 * @rfc [BAPI_XBP_JOB_START_IMMEDIATELY] writes
 * @rfc [BAPI_XBP_JOB_START_ASAP] writes
 * @rfc [BAPI_XBP_JOB_ABORT] writes
 * @rfc [BAPI_XBP_DESCHEDULE_JOB] writes
 * @rfc [BAPI_XBP_JOB_DELETE] writes
 * @rfc [BAPI_XBP_JOB_COPY] writes
 * @rfc [BAPI_XMI_LOGON] writes
 * @rfc [BAPI_XMI_LOGOFF] writes
 * @route sql: tool HandlerGetData; when list, log and status: the jobs and their status from TBTCO and the logs from the job log tables
 * @route rfc-table: rfc RFC_READ_TABLE; when list, log and status where the server serves the SQL read nowhere (a release without the data preview): the same tables, one per call
 * @route rfc: rfc BAPI_XBP_JOB_SELECT, rfc BAPI_XBP_JOB_JOBLOG_READ; when list and log what the tables leave open: the jobs where the table read is refused, a log in TemSe or in a refused table
 * @route rfc-read: rfc BAPI_XBP_JOB_READ, rfc BAPI_XBP_JOB_STATUS_GET, rfc BAPI_XBP_JOB_SPOOLLIST_READ_20; when read and spool, and status where TBTCO leaves it open
 * @route rfc-write: rfc BAPI_XBP_JOB_OPEN, rfc BAPI_XBP_JOB_ADD_ABAP_STEP, rfc BAPI_XBP_JOB_CLOSE, rfc BAPI_XBP_JOB_START_IMMEDIATELY, rfc BAPI_XBP_JOB_START_ASAP, rfc BAPI_XBP_JOB_ABORT, rfc BAPI_XBP_DESCHEDULE_JOB, rfc BAPI_XBP_JOB_DELETE, rfc BAPI_XBP_JOB_COPY; when create, start, abort, deschedule, delete and copy
 * @kind onprem
 * @tables T100, TBTCO, TBTCJOBLOG0, TBTCJOBLOG1, TBTCJOBLOG2, TBTCJOBLOG3, TBTCJOBLOG4, TBTCJOBLOG5, TBTCJOBLOG6, TBTCJOBLOG7, TBTCJOBLOG8, TBTCJOBLOG9
 * @set compact
 * @group workaround
 */

// ---- the tools of this set ---------------------------------------------------

/** The tools this script calls, by what it does with them: the one place core and compact differ. */
const TOOLS = {
  sql: (statement, rows) => ['HandlerGetData', { sql_query: statement, max_rows: rows, detail: 'medium' }],
};

/** The SQL read, as the answer names it. */
const SQL_TOOL = 'HandlerGetData';

// ---- the request ---------------------------------------------------------------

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

/** A date YYYY-MM-DD (or YYYYMMDD) as YYYYMMDD, or undefined when not given. */
function dateOf(value, where) {
  if (value === undefined) return undefined;
  const text = String(value).trim().split('-').join('');
  if (text.length !== 8 || ![...text].every((character) => character >= '0' && character <= '9')) {
    throw new Error(`${where} must be a date, YYYY-MM-DD`);
  }
  return text;
}

/** The actions this script takes. */
const ACTIONS = ['list', 'log', 'read', 'status', 'spool', 'create', 'start', 'abort', 'deschedule', 'delete', 'copy'];
const action = String(args.action ?? '');
if (!ACTIONS.includes(action)) throw new Error(`action must be one of ${ACTIONS.join(', ')}`);

/** A job count: 8 digits. */
function countOf(value, where) {
  const count = String(value ?? '').trim();
  if (count.length !== 8 || ![...count].every((character) => character >= '0' && character <= '9')) {
    throw new Error(`${where} must be the job count, 8 digits`);
  }
  return count;
}

/** A job name: at most 32 characters, no quote. */
function nameOf(value, where) {
  const name = String(value ?? '').trimEnd();
  if (!literalText(name, 32)) throw new Error(`${where} must be a job name, at most 32 characters, no quote`);
  return name;
}

/** An optional text of at most `most` characters, no quote; undefined when not given. */
function optionalText(value, where, most) {
  if (value === undefined) return undefined;
  const text = String(value).trim();
  if (!literalText(text, most)) throw new Error(`${where} must be at most ${most} characters, no quote`);
  return text;
}

/** An optional name of at most `most` characters, in upper case; undefined when not given. */
function optionalName(value, where, most) {
  if (value === undefined) return undefined;
  const text = String(value).trim().toUpperCase();
  if (!literalText(text, most)) throw new Error(`${where} must be at most ${most} characters, no quote`);
  return text;
}

/** An optional whole number of at least 1; undefined when not given. */
function optionalNumber(value, where) {
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${where} must be a whole number, at least 1`);
  return value;
}

const named = [];
for (const [at, each] of (args.jobs ?? []).entries()) {
  const name = nameOf(each?.name, `jobs[${at}]: name`);
  const count = countOf(each?.count, `jobs[${at}]: count`);
  if (!named.some((job) => job.name === name && job.count === count)) named.push({ name, count });
}
const selecting = action === 'list' || action === 'log';
const pattern = selecting && args.name !== undefined ? String(args.name) : undefined;
if (pattern !== undefined && !literalText(pattern, 32)) throw new Error('name must be a job name or a pattern with *, at most 32 characters, no quote');
if (selecting && (pattern === undefined) === (named.length === 0)) throw new Error(`${action}: give jobs or name, one of them`);
if (action === 'status' && named.length === 0) throw new Error('status: give jobs');
const from = dateOf(args.from, 'from');
const to = dateOf(args.to, 'to');
const user = optionalName(args.user, 'user', 12);
const statuses = args.status === undefined ? [] : [...new Set(String(args.status).toUpperCase())];
for (const status of statuses) {
  if (!'PSYRFAZ'.includes(status)) throw new Error('status holds job status letters: P, S, Y, R, F, A, Z');
}
/** The one job an action on a job works on: name and count, or (create) the new job's name. */
const one = ['read', 'spool', 'start', 'abort', 'deschedule', 'delete', 'copy'].includes(action)
  ? { name: nameOf(args.name, `${action}: name`), count: countOf(args.count, `${action}: count`) }
  : action === 'create'
    ? { name: nameOf(args.name, 'create: name') }
    : undefined;
const step = optionalNumber(args.step, 'step');
if (action === 'spool' && step === undefined) throw new Error('spool: give step, the step whose spool list is read');
const firstPage = optionalNumber(args.first_page, 'first_page');
const lastPage = optionalNumber(args.last_page, 'last_page');
const program = action === 'create' ? optionalName(args.program, 'program', 40) : undefined;
if (action === 'create' && program === undefined) throw new Error('create: give program, the ABAP program the step runs');
const variant = optionalName(args.variant, 'variant', 14);
const language = optionalName(args.language, 'language', 1);
const jobClass = args.job_class === undefined ? undefined : String(args.job_class).toUpperCase();
if (jobClass !== undefined && !['A', 'B', 'C'].includes(jobClass)) throw new Error('job_class must be A, B or C');
const targetServer = optionalText(args.target_server, 'target_server', 20);
const when = args.when === undefined ? undefined : String(args.when);
if (action === 'start' && when !== 'immediately' && when !== 'asap') throw new Error('start: when must be immediately or asap');
const targetName = args.target_name === undefined ? undefined : nameOf(args.target_name, 'target_name');

/** The language of the texts built from T100 for a log read from its table: the one asked for, else E. */
const TEXT_LANGUAGE = action === 'log' && language !== undefined ? language : 'E';

/** The error of an action with no way here: what it needs, and each way it could take. */
function lacking(need, ways) {
  return new Error(`${need}: this needs ${ways.join(', or ')}; none is there, so nothing was done`);
}

// ---- calls -----------------------------------------------------------------

function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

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
  const refused = (words) => ({ refused: words.split('\n').join(' ').trim() });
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

/** `work` for each of `items`, at most `mcp.parallelCalls` at once, each with its session key; the answers in order. */
async function inLanes(items, work) {
  const answers = new Array(items.length);
  let next = 0;
  const lane = async (key) => {
    while (next < items.length) {
      const at = next;
      next += 1;
      answers[at] = await work(items[at], key);
    }
  };
  const lanes = [];
  for (let key = 0; key < Math.min(mcp.parallelCalls, items.length); key += 1) lanes.push(lane(key));
  await Promise.all(lanes);
  return answers;
}

// ---- RFC_READ_TABLE, where the server serves no SQL read --------------------

/** The function module that reads a table where the server serves no SQL read. */
const READ_TABLE = 'RFC_READ_TABLE';

/** The longest line of RFC_READ_TABLE's condition (OPTIONS, RFC_DB_OPT-TEXT). */
const OPTION_WIDTH = 72;

/** The fields that tell a row of each table from the others: what the parts of a split read are joined on. */
const ROW_KEYS = { TBTCO: ['JOBNAME', 'JOBCOUNT'], TBTCJOBLOG: ['JOBNAME', 'JOBCOUNT', 'LINENUMBER'], T100: ['ARBGB', 'MSGNR'] };

/** The row key of `table`: the job log tables share one. */
const keysOf = (table) => ROW_KEYS[table.startsWith('TBTCJOBLOG') ? 'TBTCJOBLOG' : table];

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
  const options = optionLines(read.where);
  if (options === undefined) return { refused: `${what}: a word of the condition is longer than a line of ${READ_TABLE} (${OPTION_WIDTH} characters)` };
  const refusedBy = (thrown) => ({ refused: `${what}: ${READ_TABLE} refused the read: ${oneLine(thrown?.message ?? thrown)}` });
  const whole = await readTableCall(read.table, read.fields, options);
  if (whole.outputs !== undefined) return { rows: (whole.outputs.DATA ?? []).map((row) => recordOf(row.WA, whole.outputs.FIELDS ?? [])) };
  if (whole.thrown?.key !== 'DATA_BUFFER_EXCEEDED') return refusedBy(whole.thrown);
  const keys = keysOf(read.table);
  const parts = read.fields.filter((field) => !keys.includes(field)).map((field) => [...keys, field]);
  const joined = new Map();
  const seen = new Map();
  for (const part of parts) {
    const answered = await readTableCall(read.table, part, options);
    if (answered.outputs === undefined) return refusedBy(answered.thrown);
    for (const row of answered.outputs.DATA ?? []) {
      const record = recordOf(row.WA, answered.outputs.FIELDS ?? []);
      const key = keys.map((field) => record[field].trim()).join('\n');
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

/** The SQL read's words where the server serves none: then each table is read with RFC_READ_TABLE. */
let sqlNotServed;

/** The route the tables were read by: the SQL read, or RFC_READ_TABLE where the server serves none. */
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
    if (answered.notServed === undefined) return answered;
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

// ---- the jobs ------------------------------------------------------------------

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
 * The job table's condition, as its parts: joined with blanks they are one
 * condition; `bySql` for the SQL read, whose blanks differ (see likePattern).
 */
function conditionParts(bySql) {
  const parts = [];
  if (named.length > 0) {
    named.forEach((job, at) => {
      const open = at === 0 ? '( ' : '';
      const close = at === named.length - 1 ? ' )' : ' OR';
      parts.push(`${open}( ${equals('jobname', job.name, bySql)} AND jobcount = ${literal(job.count)} )${close}`);
    });
  } else if (pattern.includes('*')) {
    parts.push(likePattern('jobname', pattern, bySql));
  } else {
    parts.push(equals('jobname', pattern, bySql));
  }
  if (from !== undefined) parts.push(`AND strtdate >= ${literal(from)}`);
  if (to !== undefined) parts.push(`AND strtdate <= ${literal(to)}`);
  if (user !== undefined) parts.push(`AND sdluname = ${literal(user)}`);
  if (statuses.length > 0) parts.push(`AND status IN ( ${statuses.map(literal).join(', ')} )`);
  return parts;
}

const COLUMNS = 'jobname, jobcount, status, strtdate, strttime, enddate, endtime, sdluname, authckman, joblog';

/** The columns of a job log table this script reads. */
const LOG_COLUMNS = 'jobname, jobcount, linenumber, enterdate, entertime, msgid, msgno, msgtype, msgv1, msgv2, msgv3, msgv4';

/** The field names of an SQL column list, as RFC_READ_TABLE takes them. */
const fieldsOf = (columns) => columns.split(', ').map((column) => column.toUpperCase());

/** The condition that selects each of `jobs` by name and count; `bySql` for the SQL read. */
function jobKeys(jobs, bySql) {
  return jobs.map((job) => `( ${equals('jobname', job.name, bySql)} AND jobcount = ${literal(job.count)} )`).join(' OR ');
}

/** `YYYYMMDD` and `HHMMSS` as `YYYY-MM-DD HH:MM:SS`; nothing for an initial date. */
function momentOf(date, time) {
  const day = String(date ?? '').trim();
  if (day.length !== 8 || day === '00000000') return undefined;
  const clock = String(time ?? '').trim().padStart(6, '0');
  return `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)} ${clock.slice(0, 2)}:${clock.slice(2, 4)}:${clock.slice(4, 6)}`;
}

/** A job status letter in words, as SM37 names it. */
const STATUS = { P: 'scheduled', S: 'released', Y: 'ready', R: 'active', F: 'finished', A: 'cancelled' };

/** A job's header from a record with TBTCO's field names (a TBTCO row, BAPIXMJOB). */
function jobOf(record) {
  const letter = cell(record, 'STATUS').trim();
  const job = { name: cell(record, 'JOBNAME'), count: cell(record, 'JOBCOUNT').trim(), status: STATUS[letter] ?? letter };
  const started = momentOf(cell(record, 'STRTDATE'), cell(record, 'STRTTIME'));
  const ended = momentOf(cell(record, 'ENDDATE'), cell(record, 'ENDTIME'));
  if (started !== undefined) job.started = started;
  if (ended !== undefined) job.ended = ended;
  job.user = cell(record, 'SDLUNAME').trim();
  job.client = cell(record, 'AUTHCKMAN').trim();
  return job;
}

/** How TBTCO-JOBLOG starts for a job whose log holds no stored line. */
const TRIVIAL = 'TRIV';

/**
 * The source clause of each job log read, by the digit TBTCO-JOBLOG names
 * after DB: written out, so the tables the code reads are the ones its
 * header declares.
 */
const JOBLOG_FROM = ['FROM tbtcjoblog0', 'FROM tbtcjoblog1', 'FROM tbtcjoblog2', 'FROM tbtcjoblog3', 'FROM tbtcjoblog4', 'FROM tbtcjoblog5', 'FROM tbtcjoblog6', 'FROM tbtcjoblog7', 'FROM tbtcjoblog8', 'FROM tbtcjoblog9'];

/** The job log table TBTCO-JOBLOG names ("DB" and its digit), or undefined for a log kept elsewhere. */
function logTable(joblog) {
  const digit = joblog.slice(2, 3);
  return joblog.startsWith('DB') && digit !== '' && '0123456789'.includes(digit) ? `TBTCJOBLOG${digit}` : undefined;
}

/** So many (job or message) keys in one SQL condition: no statement grows long. */
const KEYS_PER_READ = 40;

/** `list` in pieces of at most `size`. */
function chunks(list, size) {
  const pieces = [];
  for (let at = 0; at < list.length; at += size) pieces.push(list.slice(at, at + size));
  return pieces;
}

/**
 * `text` of T100 with the message's variables put in, as ABAP's MESSAGE ...
 * INTO puts them: &1 to &4 by number, each other & the next variable in turn,
 * && an &. The caller drops its trailing blanks, as a text field of ABAP has none.
 */
function messageText(text, variables) {
  let built = '';
  let next = 0;
  for (let at = 0; at < text.length; at += 1) {
    const character = text[at];
    if (character !== '&') {
      built += character;
      continue;
    }
    const after = text[at + 1] ?? '';
    if (after === '&') {
      built += '&';
      at += 1;
    } else if (after !== '' && '1234'.includes(after)) {
      built += variables[Number(after) - 1] ?? '';
      at += 1;
    } else {
      built += variables[next] ?? '';
      next += 1;
    }
  }
  return built;
}

/** A line of a job log table as the answer carries it, its text from `texts` (T100), as BP_JOBLOG_READ builds it. */
function lineOf(row, texts) {
  const id = cell(row, 'MSGID');
  const type = cell(row, 'MSGTYPE');
  const number = cell(row, 'MSGNO');
  const variables = ['MSGV1', 'MSGV2', 'MSGV3', 'MSGV4'].map((name) => cell(row, name));
  const given = variables.some((value) => value !== '') ? { variables } : {};
  const time = momentOf(cell(row, 'ENTERDATE'), cell(row, 'ENTERTIME')) ?? '';
  if (id === '' || type === '') {
    return { time, type: '', message: '', text: '', ...given, blank: 'the stored line names no message (no message class or type): SAP answers it with no message and no text' };
  }
  const line = { time, type, message: `${id}/${number}` };
  if (texts.refused !== undefined) return { ...line, text: '', ...given, unread: `its text was not read: ${texts.refused}` };
  const text = texts.map.get(`${id}/${number}`);
  if (text === undefined) return { ...line, text: '', ...given, unread: `T100 holds no text of it in language ${TEXT_LANGUAGE}` };
  return { ...line, text: messageText(text, variables).trimEnd() };
}

/** The T100 texts of the messages `lines` name, in `TEXT_LANGUAGE`, by `ID/NUMBER`; or `refused` with the words. */
async function messageTexts(lines, incomplete) {
  const keys = new Map();
  for (const row of lines) {
    const id = cell(row, 'MSGID');
    const number = cell(row, 'MSGNO');
    if (id !== '' && cell(row, 'MSGTYPE') !== '') keys.set(`${id}/${number}`, { id, number });
  }
  const map = new Map();
  const reads = await inLanes(chunks([...keys.values()], KEYS_PER_READ), (piece, key) => {
    const wantedKeys = piece.map((each) => `( arbgb = ${literal(each.id)} AND msgnr = ${literal(each.number)} )`).join(' OR ');
    const where = `sprsl = ${literal(TEXT_LANGUAGE)} AND ( ${wantedKeys} )`;
    const read = { sql: `SELECT arbgb, msgnr, text FROM t100 WHERE ${where}`, table: 'T100', fields: ['ARBGB', 'MSGNR', 'TEXT'], where };
    return tableRows(read, piece.length, key, 'the message texts (T100)');
  });
  for (const read of reads) {
    if (read.refused !== undefined) return { refused: read.refused };
    if (read.incomplete !== undefined) incomplete.push(read.incomplete);
    for (const row of read.rows) map.set(`${cell(row, 'ARBGB')}/${cell(row, 'MSGNR')}`, cell(row, 'TEXT'));
  }
  return { map };
}

/**
 * The logs of `inTables`, each read from the job log table TBTCO names, by
 * job name and count, in line order, its texts from T100: each job's
 * `log` set, or `refused` with the words where the SQL read refused its
 * table; answers how many logs it read. A read SAP counts more rows of
 * than came is said in `incomplete`.
 */
async function logsBySql(inTables, incomplete) {
  if (inTables.length === 0) return 0;
  const byTable = new Map();
  for (const job of inTables) {
    const table = logTable(job.joblog);
    byTable.set(table, [...(byTable.get(table) ?? []), job]);
  }
  const pieces = [];
  for (const [table, members] of byTable) {
    for (const piece of chunks(members, KEYS_PER_READ)) pieces.push({ table, piece });
  }
  const reads = await inLanes(pieces, ({ table, piece }, key) => {
    const where = jobKeys(piece, false);
    const sql = fitted((how) => `SELECT ${LOG_COLUMNS} ${JOBLOG_FROM[Number(table.slice(-1))]} WHERE ${jobKeys(piece, how)}`);
    return tableRows({ sql, table, fields: fieldsOf(LOG_COLUMNS), where }, piece.length * 20, key, `the job logs (${table})`);
  });
  const rows = new Map();
  pieces.forEach(({ piece }, at) => {
    const read = reads[at];
    if (read.refused !== undefined) {
      for (const job of piece) job.refused = read.refused;
      return;
    }
    if (read.incomplete !== undefined) incomplete.push(read.incomplete);
    for (const job of piece) rows.set(job, read.rows.filter((row) => cell(row, 'JOBNAME') === job.name && cell(row, 'JOBCOUNT') === job.count));
  });
  if (rows.size === 0) return 0;
  const texts = await messageTexts([...rows.values()].flat(), incomplete);
  for (const [job, lines] of rows) {
    const ordered = [...lines].sort((first, second) => Number(cell(first, 'LINENUMBER')) - Number(cell(second, 'LINENUMBER')));
    if (ordered.length === 0) job.refused = `TBTCO names ${logTable(job.joblog)} for its log, which holds no line of it`;
    else job.answer.log = ordered.map((row) => lineOf(row, texts));
  }
  return [...rows.values()].filter((lines) => lines.length > 0).length;
}

/** Whether a job is one asked for, as SQL's LIKE may match more. */
function wanted(job) {
  if (pattern === undefined) return named.some((asked) => asked.name === job.name && asked.count === job.count);
  return matches(pattern, job.name);
}

/** Each job asked for by its name and count that is not among `jobs`: absent, with why. */
function absentOf(jobs, incomplete) {
  const none = from === undefined && to === undefined && user === undefined && statuses.length === 0 ? 'no such job' : 'no such job that meets the other conditions';
  return named
    .filter((asked) => !jobs.some((job) => job.name === asked.name && job.count === asked.count))
    .map((asked) => ({ ...asked, why: incomplete === undefined ? none : `not found, but ${incomplete}` }));
}

// ---- the XBP interface (RFC) ------------------------------------------------

/** The external user every XBP call names (BAPIXMLOGR-EXTUSER, 16 characters). */
const EXTERNAL_USER = 'MCP-ABAP-ADT';

/** The XMI logon a system without the default XBP logon asks for, and its end. */
const LOGON = 'BAPI_XMI_LOGON';
const LOGOFF = 'BAPI_XMI_LOGOFF';
const SELECT = 'BAPI_XBP_JOB_SELECT';
const JOBLOG = 'BAPI_XBP_JOB_JOBLOG_READ';

/** The module each action other than list and log calls over RFC. */
const MODULES = {
  read: ['BAPI_XBP_JOB_READ'],
  status: ['BAPI_XBP_JOB_STATUS_GET'],
  spool: ['BAPI_XBP_JOB_SPOOLLIST_READ_20'],
  create: ['BAPI_XBP_JOB_OPEN', 'BAPI_XBP_JOB_ADD_ABAP_STEP', 'BAPI_XBP_JOB_CLOSE'],
  start: [when === 'asap' ? 'BAPI_XBP_JOB_START_ASAP' : 'BAPI_XBP_JOB_START_IMMEDIATELY'],
  abort: ['BAPI_XBP_JOB_ABORT'],
  deschedule: ['BAPI_XBP_DESCHEDULE_JOB'],
  delete: ['BAPI_XBP_JOB_DELETE'],
  copy: ['BAPI_XBP_JOB_COPY'],
};

/** Whether the run can call `module`: an RFC connection, and the module on the operator's allow list. */
const callable = (module) => mcp.rfc.connected && mcp.rfc.modules.includes(module);

/** How the RFC route of `module` is opened, as an unread fact says it. */
function rfcHow(module) {
  const logon = `on a system without the default XBP logon, ${LOGON} and ${LOGOFF} too`;
  return mcp.rfc.connected ? `${module} on the RFC destination's allow list (${logon})` : `an RFC destination with ${module} on its allow list (${logon})`;
}

/** Why the RFC route of `module` is closed, in words. */
function rfcWhy(module) {
  return mcp.rfc.connected ? `${module} is not on the RFC destination's allow list` : `the run's connection is no RFC one, so ${module} cannot be called`;
}

/** Whether the run may take the XMI logon: both its modules on the allow list, so the logon it takes it also ends. */
const mayLogOn = () => callable(LOGON) && callable(LOGOFF);

/** How the XMI logon is opened, as an unread fact says it. */
const XMI_HOW = `${LOGON} and ${LOGOFF} on the RFC destination's allow list: the system has no default XBP logon, and the run logs on to XBP 3.0 for its reads and off at its end`;

/** Where the run logged on to XBP: once, on the first XM/028. */
let loggedOn = false;

/** A BAPI's RETURN, as one line: its message and its ID/number; empty for none. */
function returnWords(given) {
  const result = Array.isArray(given) ? given.find((each) => 'EAX'.includes(String(each?.TYPE ?? ' ').trim() || ' ')) ?? given[0] : given;
  const message = String(result?.MESSAGE ?? '').trim();
  const id = String(result?.ID ?? '').trim();
  const number = String(result?.NUMBER ?? '').trim();
  const where = id === '' ? '' : ` (${id}/${number})`;
  return `${message}${where}`;
}

/** Whether a BAPI's RETURN says it failed: a type E, A or X. */
function failed(given) {
  const all = Array.isArray(given) ? given : [given];
  return all.some((each) => {
    const type = String(each?.TYPE ?? '').trim();
    return type !== '' && 'EAX'.includes(type);
  });
}

/** Whether a BAPI's RETURN is XMI's XM/028: not logged on to the interface. */
function notLoggedOn(given) {
  const all = Array.isArray(given) ? given : [given];
  return all.some((each) => String(each?.ID ?? '').trim() === 'XM' && String(each?.NUMBER ?? '').trim() === '028');
}

/**
 * Calls the XBP module `module` with `parameters` and the external user. A
 * system without the default XBP logon answers XM/028: where BAPI_XMI_LOGON
 * is allowed the run logs on to XBP 3.0 once and repeats the call; the logoff
 * is the run's end. The answer's RETURN is the caller's to judge; an RFC
 * failure rejects with its words.
 */
async function xbp(module, parameters) {
  const call = () => mcp.rfcCall(module, { EXTERNAL_USER_NAME: EXTERNAL_USER, ...parameters });
  const outputs = await call();
  if (loggedOn || !notLoggedOn(outputs.RETURN) || !mayLogOn()) return outputs;
  const logon = await mcp.rfcCall(LOGON, { EXTCOMPANY: EXTERNAL_USER, EXTPRODUCT: EXTERNAL_USER, INTERFACE: 'XBP', VERSION: '3.0' });
  if (failed(logon.RETURN)) throw new Error(`${module} needs a logon to the XBP interface, and ${LOGON} refused it: ${returnWords(logon.RETURN)}; nothing was done`);
  loggedOn = true;
  return call();
}

/** The words of a refused call: SAP's message, and what XM/028 needs where the logon is not allowed. */
function refusal(module, given) {
  const words = `${module}: ${returnWords(given)}`;
  if (!notLoggedOn(given)) return words;
  if (loggedOn) return `${words}; the run logged on to XBP 3.0 (${LOGON}), and SAP still answers that it is not logged on`;
  return `${words}; the system has no default XBP logon: reading jobs over XBP needs the XMI logon, and ${LOGON} and ${LOGOFF} are not both on the allow list for this run to log on and off`;
}

/** The outputs of a call SAP did not refuse; a refusal is the run's error, `after` saying what was done before it. */
async function xbpDone(module, parameters, after = '') {
  const outputs = await xbp(module, parameters);
  if (failed(outputs.RETURN)) throw new Error(`${refusal(module, outputs.RETURN)}${after}`);
  return outputs;
}

/** A record's fields with text: each trimmed, the empty ones left out. */
function filled(record) {
  const kept = {};
  for (const [field, value] of Object.entries(record ?? {})) {
    const text = typeof value === 'string' ? value.trim() : value;
    if (text !== '' && text !== null && text !== undefined && text !== 0) kept[field] = text;
  }
  return kept;
}

/** The status letters a selection keeps: the ones asked for, else all of them. */
const SELECTION_FLAGS = { P: 'PRELIM', S: 'SCHEDUL', Y: 'READY', R: 'RUNNING', F: 'FINISHED', A: 'ABORTED' };

/**
 * The jobs BAPI_XBP_JOB_SELECT selects (its JOB_HEAD, BAPIXMJOB): by each
 * name and count, or by the pattern and the other conditions; `refused`
 * with the words where the system asks for the XMI logon this run may not
 * take. Another refusal is the run's error.
 */
async function selectedJobs() {
  const flags = {};
  for (const [letter, flag] of Object.entries(SELECTION_FLAGS)) flags[flag] = statuses.length === 0 || statuses.includes(letter) ? 'X' : '';
  const conditions = {
    USERNAME: user ?? '*',
    ...(from === undefined ? {} : { FROM_DATE: from }),
    ...(to === undefined ? {} : { TO_DATE: to }),
    ...flags,
  };
  const wantedJobs = named.length > 0 ? named.map((job) => ({ JOBNAME: job.name, JOBCOUNT: job.count })) : [{ JOBNAME: pattern, JOBCOUNT: '*' }];
  const found = [];
  for (const job of wantedJobs) {
    const outputs = await xbp(SELECT, { JOB_SELECT_PARAM: { ...job, ...conditions } });
    if (failed(outputs.RETURN)) {
      // No job meets the selection: SAP answers it as an error, with no job.
      const none = (outputs.JOB_HEAD ?? []).length === 0;
      if (none && !notLoggedOn(outputs.RETURN)) continue;
      if (notLoggedOn(outputs.RETURN)) return { refused: refusal(SELECT, outputs.RETURN) };
      throw new Error(refusal(SELECT, outputs.RETURN));
    }
    for (const record of outputs.JOB_HEAD ?? []) {
      const answer = jobOf(record);
      if (!found.some((each) => each.name === answer.name && each.count === answer.count)) found.push(answer);
    }
  }
  return { jobs: found.filter(wanted) };
}

/** A line of a log BAPI_XBP_JOB_JOBLOG_READ answers (TBTC5): its text as SAP built it. */
function protocolLine(row) {
  const id = cell(row, 'MSGID');
  const type = cell(row, 'MSGTYPE');
  const time = momentOf(cell(row, 'ENTERDATE'), cell(row, 'ENTERTIME')) ?? '';
  const variables = ['MSGV1', 'MSGV2', 'MSGV3', 'MSGV4'].map((name) => cell(row, name));
  const given = variables.some((value) => value !== '') ? { variables } : {};
  if (id === '' || type === '') {
    return { time, type: '', message: '', text: cell(row, 'TEXT'), ...given, blank: 'the line names no message (no message class or type), as SAP answers it' };
  }
  return { time, type, message: `${id}/${cell(row, 'MSGNO')}`, text: cell(row, 'TEXT') };
}

/** Each job's log, read with BAPI_XBP_JOB_JOBLOG_READ: its `log` set, or `refused` with SAP's words. */
async function logsByRfc(jobs) {
  for (const job of jobs) {
    const outputs = await xbp(JOBLOG, { JOBNAME: job.name, JOBCOUNT: job.count, PROT_NEW: 'X' });
    if (failed(outputs.RETURN)) {
      job.refused = refusal(JOBLOG, outputs.RETURN);
      if (notLoggedOn(outputs.RETURN) && !loggedOn) job.how = XMI_HOW;
    } else {
      job.refused = undefined;
      job.answer.log = (outputs.JOB_PROTOCOL_NEW ?? []).map(protocolLine);
    }
  }
}

// ---- the answer ------------------------------------------------------------------

/** What each route gave, in the order they gave it: `{ route, gave, jobs? }`. */
const byRoute = [];

/** Records that `route` gave `gave`, for `jobs` jobs where it is a number. */
function gave(route, what, jobs) {
  if (jobs === 0) return;
  byRoute.push(jobs === undefined ? { route, gave: what } : { route, gave: what, jobs });
}

/** What was not read, said first: `{ what, jobs?, why, how? }`. */
const unread = [];

/** `jobs` as the summary names them: NAME COUNT. */
const namesOf = (jobs) => jobs.map((job) => `${job.name} ${job.count}`);

/** Each unread log of `jobs`, grouped by why: one entry per reason. */
function unreadLogs(jobs) {
  const byWhy = new Map();
  for (const job of jobs) {
    if (job.answer.log_unread === undefined) continue;
    const key = `${job.answer.log_unread}\n${job.how ?? ''}`;
    byWhy.set(key, [...(byWhy.get(key) ?? []), job]);
  }
  for (const members of byWhy.values()) {
    const [first] = members;
    unread.push({ what: 'the log', jobs: namesOf(members), why: first.answer.log_unread, ...(first.how === undefined ? {} : { how: first.how }) });
  }
}

/** How many of `jobs` are in each status. */
function statusesOf(jobs) {
  const counted = {};
  for (const job of jobs) {
    if (job.status !== undefined) counted[job.status] = (counted[job.status] ?? 0) + 1;
  }
  return counted;
}

/** The summary: unread first, then the facts, then the routes. */
function summaryOf(facts) {
  return { ...(unread.length > 0 ? { unread } : {}), action, ...facts, routes: [...new Set(byRoute.map((each) => each.route))], by_route: byRoute };
}

// ---- list and log --------------------------------------------------------------

/**
 * list and log: the jobs from TBTCO by the SQL read, else by
 * BAPI_XBP_JOB_SELECT over RFC; for log, each log from its job log table,
 * and over RFC (BAPI_XBP_JOB_JOBLOG_READ) the logs the tables did not give.
 * Where neither route gives the jobs, a log asked for by name and count is
 * still read over RFC, its header said unread.
 */
async function selected() {
  const incomplete = [];
  const condition = conditionParts(false).join(' ');
  const jobsRead = { sql: fitted((how) => `SELECT ${COLUMNS} FROM tbtco WHERE ${conditionParts(how).join(' ')}`), table: 'TBTCO', fields: fieldsOf(COLUMNS), where: condition };
  const read = await tableRows(jobsRead, Math.max(named.length, 1), 0, 'the jobs (TBTCO)');
  let jobs;
  let absent = [];
  let headersBySql = false;
  if (read.refused === undefined) {
    headersBySql = true;
    if (read.incomplete !== undefined) incomplete.push(read.incomplete);
    jobs = read.rows.map((row) => ({ name: cell(row, 'JOBNAME'), count: cell(row, 'JOBCOUNT').trim(), joblog: cell(row, 'JOBLOG'), answer: jobOf(row) })).filter((job) => wanted(job.answer));
    absent = absentOf(jobs, read.incomplete);
    gave(tableRoute(), 'the jobs (TBTCO)', jobs.length);
  } else if (callable(SELECT)) {
    const selection = await selectedJobs();
    if (selection.refused !== undefined) {
      unread.push({ what: 'the jobs', why: `${read.refused}; ${selection.refused}`, ...(loggedOn ? {} : { how: XMI_HOW }) });
      return { summary: summaryOf({ jobs: 0 }), data: [] };
    }
    jobs = selection.jobs.map((answer) => ({ name: answer.name, count: answer.count, answer }));
    absent = absentOf(jobs, undefined);
    gave('rfc', `the jobs (${SELECT})`, jobs.length);
  } else if (action === 'log' && pattern === undefined && callable(JOBLOG)) {
    jobs = named.map((job) => ({ name: job.name, count: job.count, answer: { name: job.name, count: job.count } }));
    unread.push({
      what: 'the status, start, end, scheduling user and client',
      jobs: namesOf(jobs),
      why: `the jobs could be read neither from TBTCO (${read.refused}) nor over RFC (${rfcWhy(SELECT)}); a job asked for that does not exist shows as a refused log`,
      how: `${read.how ?? 'start the server with --enable-data-tools'}, or ${rfcHow(SELECT)}`,
    });
  } else {
    const ways = [
      `the SQL read (${SQL_TOOL}: start the server with --enable-data-tools; ${read.refused})`,
      `${READ_TABLE} over RFC where the server serves no SQL read (an RFC destination with it on the allow list)`,
      `${action === 'log' && pattern === undefined ? JOBLOG : SELECT} over RFC (an RFC destination with it on the allow list)`,
    ];
    throw lacking('the jobs (TBTCO)', ways);
  }
  for (const each of incomplete) unread.push({ what: 'jobs beyond those read', why: each });

  if (action === 'list') {
    const data = jobs.map((job) => job.answer);
    return { summary: summaryOf({ jobs: data.length, statuses: statusesOf(data), ...(absent.length > 0 ? { absent } : {}) }), data };
  }

  // The logs: from the tables where TBTCO names one, the rest over RFC.
  const logIncomplete = [];
  const overRfc = [];
  let fromTables = 0;
  if (headersBySql) {
    for (const job of jobs) {
      if (job.joblog === '') {
        job.answer.log = [];
        job.answer.empty = 'TBTCO names no job log for it: SAP keeps none';
      } else if (job.joblog.startsWith(TRIVIAL)) {
        job.answer.log = [];
        job.answer.empty = 'TBTCO marks its job log trivial (TRIV): no line of it is stored';
      }
    }
    const inTables = jobs.filter((job) => job.answer.log === undefined && logTable(job.joblog) !== undefined);
    fromTables = await logsBySql(inTables, logIncomplete);
    gave(tableRoute(), 'the logs (TBTCJOBLOG<n>, texts from T100)', fromTables);
    for (const job of jobs) {
      if (job.answer.log !== undefined) continue;
      // A log in TemSe (a TBTCO-JOBLOG of neither DB<n> nor TRIV) is not in a
      // table: BAPI_XBP_JOB_JOBLOG_READ calls BP_JOBLOG_READ, whose LBTCHF08
      // read_joblog_from_other reads it with COMMON_LOG_READ_T100.
      job.refused ??= 'its log lies in TemSe, outside the job log tables (TBTCJOBLOG0 to 9)';
      overRfc.push(job);
    }
    for (const each of logIncomplete) unread.push({ what: 'part of the log lines or their texts', why: each });
  } else {
    for (const job of jobs) job.refused = `the job log tables were not read: ${read.refused}`;
    overRfc.push(...jobs);
  }
  if (overRfc.length > 0) {
    if (callable(JOBLOG)) {
      await logsByRfc(overRfc);
      gave('rfc', `the logs (${JOBLOG}, texts as SAP built them)`, overRfc.filter((job) => job.answer.log !== undefined).length);
      for (const job of overRfc) {
        if (job.answer.log === undefined) job.answer.log_unread = job.refused;
      }
    } else {
      for (const job of overRfc) {
        job.answer.log_unread = job.refused === undefined ? rfcWhy(JOBLOG) : `${job.refused}; ${rfcWhy(JOBLOG)}`;
        job.how = rfcHow(JOBLOG);
      }
    }
  }
  unreadLogs(jobs);
  const data = jobs.map((job) => job.answer);
  const lines = data.reduce((sum, job) => sum + (job.log?.length ?? 0), 0);
  return {
    summary: summaryOf({
      jobs: data.length,
      ...(headersBySql || callable(SELECT) ? { statuses: statusesOf(data) } : {}),
      ...(absent.length > 0 ? { absent } : {}),
      lines,
      ...(fromTables > 0 ? { language: TEXT_LANGUAGE } : {}),
    }),
    data,
  };
}

// ---- the other actions, over RFC ---------------------------------------------

/** A job asked for by name and count, as an action on it answers it. */
const jobNamed = (job) => ({ name: job.name, count: job.count });

/** The module that reads a job's status over XBP. */
const STATUS_GET = 'BAPI_XBP_JOB_STATUS_GET';

/**
 * status: each job's status from TBTCO by the table read; where the table
 * read is refused, each over RFC by BAPI_XBP_JOB_STATUS_GET where the
 * allow list holds it; what neither gives is unread, said first.
 */
async function statusOf() {
  const where = jobKeys(named, false);
  const read = await tableRows({ sql: fitted((how) => `SELECT jobname, jobcount, status FROM tbtco WHERE ${jobKeys(named, how)}`), table: 'TBTCO', fields: ['JOBNAME', 'JOBCOUNT', 'STATUS'], where }, named.length, 0, 'the status (TBTCO)');
  const data = [];
  const absent = [];
  if (read.refused === undefined) {
    for (const job of named) {
      const row = read.rows.find((each) => cell(each, 'JOBNAME') === job.name && cell(each, 'JOBCOUNT').trim() === job.count);
      if (row === undefined) absent.push({ ...jobNamed(job), why: read.incomplete === undefined ? 'no such job' : `not found, but ${read.incomplete}` });
      else data.push({ ...jobNamed(job), status: STATUS[cell(row, 'STATUS').trim()] ?? cell(row, 'STATUS').trim() });
    }
    gave(tableRoute(), 'the status (TBTCO)', data.length);
  } else if (callable(STATUS_GET)) {
    const left = [];
    let why;
    for (const job of named) {
      const outputs = await xbp(STATUS_GET, { JOBNAME: job.name, JOBCOUNT: job.count });
      if (!failed(outputs.RETURN)) {
        const letter = String(outputs.STATUS ?? '').trim();
        data.push({ ...jobNamed(job), status: STATUS[letter] ?? letter });
      } else if (notLoggedOn(outputs.RETURN)) {
        left.push(job);
        why = `${read.refused}; ${refusal(STATUS_GET, outputs.RETURN)}`;
      } else {
        absent.push({ ...jobNamed(job), why: refusal(STATUS_GET, outputs.RETURN) });
      }
    }
    if (left.length > 0) unread.push({ what: 'the status', jobs: namesOf(left), why, ...(loggedOn ? {} : { how: XMI_HOW }) });
    gave('rfc-read', `the status (${STATUS_GET})`, data.length);
  } else {
    unread.push({ what: 'the status', jobs: namesOf(named), why: `${read.refused}; ${rfcWhy(STATUS_GET)}`, how: `${read.how ?? 'start the server with --enable-data-tools'}, or ${rfcHow(STATUS_GET)}` });
  }
  return { summary: summaryOf({ jobs: data.length, statuses: statusesOf(data), ...(absent.length > 0 ? { absent } : {}) }), data };
}

/** The run's actions but list and log, over RFC: the answer of each. */
async function byRfc() {
  if (action === 'status') return statusOf();
  if (action === 'read') {
    const outputs = await xbpDone('BAPI_XBP_JOB_READ', { JOBNAME: one.name, JOBCOUNT: one.count });
    const definition = { ...one, header: filled(outputs.JOBHEAD), steps: (outputs.STEPS ?? []).map(filled) };
    gave('rfc-read', 'the header and the steps (BAPI_XBP_JOB_READ)');
    return { summary: summaryOf({ job: one, steps: definition.steps.length }), data: [definition] };
  }
  if (action === 'spool') {
    const outputs = await xbpDone('BAPI_XBP_JOB_SPOOLLIST_READ_20', {
      JOBNAME: one.name,
      JOBCOUNT: one.count,
      STEP_NUMBER: step,
      PLAIN: 'X',
      ...(firstPage === undefined ? {} : { FIRST_PAGE: firstPage }),
      ...(lastPage === undefined ? {} : { LAST_PAGE: lastPage }),
    });
    const lines = (outputs.SPOOL_LIST_PLAIN ?? []).map((row) => Object.values(row ?? {}).map((value) => String(value ?? '')).join('').trimEnd());
    gave('rfc-read', 'the spool list (BAPI_XBP_JOB_SPOOLLIST_READ_20)');
    return { summary: summaryOf({ job: one, step, lines: lines.length }), data: [{ ...one, step, lines }] };
  }
  if (action === 'create') return created();
  const words = {
    start: when === 'asap' ? 'started as soon as possible' : 'started at once',
    abort: 'cancelled',
    deschedule: 'descheduled: released no more, it waits as scheduled',
    delete: 'deleted, with its log',
  };
  const job = { JOBNAME: one.name, JOBCOUNT: one.count };
  if (action === 'copy') {
    const outputs = await xbpDone('BAPI_XBP_JOB_COPY', {
      SOURCE_JOBNAME: one.name,
      SOURCE_JOBCOUNT: one.count,
      ...(targetName === undefined ? {} : { TARGET_JOBNAME: targetName }),
      ...(step === undefined ? {} : { STEP_NUMBER: step }),
    });
    const copy = { name: targetName ?? one.name, count: String(outputs.TARGET_JOBCOUNT ?? '').trim() };
    gave('rfc-write', 'the copy (BAPI_XBP_JOB_COPY)');
    return { summary: summaryOf({ job: one, copy, done: `copied as job ${copy.name} ${copy.count}, scheduled` }), data: [] };
  }
  if (action === 'start') await xbpDone(MODULES.start[0], { ...job, TARGET_SERVER: targetServer ?? '' });
  else await xbpDone(MODULES[action][0], job);
  gave('rfc-write', `the job ${words[action]} (${MODULES[action][0]})`);
  return { summary: summaryOf({ job: one, done: words[action] }), data: [] };
}

/**
 * A job of one ABAP step, made with BAPI_XBP_JOB_OPEN, its step added and
 * the definition closed: scheduled, waiting for a start. Where the step or
 * the close is refused, the job half made is deleted again
 * (BAPI_XBP_JOB_DELETE, where allowed), and the error says so.
 */
async function created() {
  const opened = await xbpDone('BAPI_XBP_JOB_OPEN', { JOBNAME: one.name, ...(jobClass === undefined ? {} : { JOBCLASS: jobClass }) });
  const count = String(opened.JOBCOUNT ?? '').trim();
  const job = { JOBNAME: one.name, JOBCOUNT: count };
  const undone = async () => {
    if (!callable('BAPI_XBP_JOB_DELETE')) return `; the job ${one.name} ${count} it opened is left, scheduled without a whole definition: BAPI_XBP_JOB_DELETE is not on the allow list to delete it`;
    const deleted = await xbp('BAPI_XBP_JOB_DELETE', job);
    return failed(deleted.RETURN)
      ? `; the job ${one.name} ${count} it opened is left, and its deletion was refused: ${refusal('BAPI_XBP_JOB_DELETE', deleted.RETURN)}`
      : `; the job ${one.name} ${count} it opened was deleted again`;
  };
  const added = await xbp('BAPI_XBP_JOB_ADD_ABAP_STEP', {
    ...job,
    ABAP_PROGRAM_NAME: program,
    ...(variant === undefined ? {} : { ABAP_VARIANT_NAME: variant }),
    ...(user === undefined ? {} : { SAP_USER_NAME: user }),
    ...(language === undefined ? {} : { LANGUAGE: language }),
  });
  if (failed(added.RETURN)) throw new Error(`${refusal('BAPI_XBP_JOB_ADD_ABAP_STEP', added.RETURN)}${await undone()}`);
  const closed = await xbp('BAPI_XBP_JOB_CLOSE', { ...job, ...(targetServer === undefined ? {} : { TARGET_SERVER: targetServer }) });
  if (failed(closed.RETURN)) throw new Error(`${refusal('BAPI_XBP_JOB_CLOSE', closed.RETURN)}${await undone()}`);
  gave('rfc-write', 'the job created (BAPI_XBP_JOB_OPEN, BAPI_XBP_JOB_ADD_ABAP_STEP, BAPI_XBP_JOB_CLOSE)');
  return { summary: summaryOf({ job: { name: one.name, count }, step: Number(added.STEP_NUMBER ?? 1), done: 'created, scheduled: it runs once started' }), data: [] };
}

// ---- the run ----------------------------------------------------------------

if (!selecting && action !== 'status' && !MODULES[action].every(callable)) {
  const needs = MODULES[action];
  throw lacking(action, [`${needs.join(' and ')} over RFC (an RFC destination with ${needs.length === 1 ? 'it' : 'them'} on the allow list): ${action} has no other way`]);
}

/** The XBP logon the run took, ended: what the answer says of it. */
async function loggedOff() {
  try {
    const outputs = await mcp.rfcCall(LOGOFF, { INTERFACE: 'XBP' });
    return failed(outputs.RETURN) ? `logged on to XBP 3.0 (${LOGON}); ${LOGOFF} refused the logoff: ${returnWords(outputs.RETURN)}` : `logged on to XBP 3.0 (${LOGON}) and off (${LOGOFF})`;
  } catch (thrown) {
    return `logged on to XBP 3.0 (${LOGON}); ${LOGOFF} failed: ${oneLine(thrown?.message ?? thrown)}`;
  }
}

let answer;
let failure;
try {
  answer = selecting ? await selected() : await byRfc();
} catch (thrown) {
  failure = thrown;
}
const logon = loggedOn ? await loggedOff() : undefined;
if (failure !== undefined) {
  if (logon !== undefined && failure instanceof Error) failure.message = `${failure.message} (${logon})`;
  throw failure;
}
return logon === undefined ? answer : { summary: { ...answer.summary, logon }, data: answer.data };

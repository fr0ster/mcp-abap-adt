/**
 * @script background-jobs
 * @description Background jobs (SM37), which ADT does not serve: lists jobs and reads their logs
 * from SAP's tables, or, over RFC with the XBP interface, also reads, starts, stops, copies and deletes them;
 * stores each job in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Works with background jobs (SM37), which ADT does not serve. action names what is done. Over RFC, with the XBP modules on the server's allow list (mcp.rfc), every action goes through the XBP interface (BAPI_XBP_*, external user MCP-ABAP-ADT): list (BAPI_XBP_JOB_SELECT), log (BAPI_XBP_JOB_JOBLOG_READ, TemSe logs included), read (BAPI_XBP_JOB_READ: header and steps), status (BAPI_XBP_JOB_STATUS_GET), spool (BAPI_XBP_JOB_SPOOLLIST_READ_20), and the writing ones: create (BAPI_XBP_JOB_OPEN, BAPI_XBP_JOB_ADD_ABAP_STEP, BAPI_XBP_JOB_CLOSE: a scheduled job of one ABAP step; a job half made is deleted again), start (BAPI_XBP_JOB_START_IMMEDIATELY or BAPI_XBP_JOB_START_ASAP), abort (BAPI_XBP_JOB_ABORT), deschedule (BAPI_XBP_DESCHEDULE_JOB), delete (BAPI_XBP_JOB_DELETE), copy (BAPI_XBP_JOB_COPY). A system without the default XBP logon answers XM/028; with BAPI_XMI_LOGON allowed the run logs on to XBP 3.0 once, repeats that call and logs off at its end (BAPI_XMI_LOGOFF), else XM/028 is the answer. Job control is not a development object: the server's set (ro or rw) does not bound it; the allow list does, module by module. Without the XBP module an action needs, list and log are read from SAP's tables with the SQL read (--enable-data-tools): the jobs from TBTCO by name (a * pattern), start date, user and status, or as named; a log SAP keeps in its job log tables (TBTCO-JOBLOG DB<n>) from TBTCJOBLOG<n>, each text built from T100 as BP_JOBLOG_READ builds it, in English (E); a log marked trivial (TRIV) has no stored line; a log in TemSe is not in a table, and the job says so and names the way to it. The other actions have no way without RFC and say so.",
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
 *     "language": {"type": "string", "description": "create: the step's language, one letter (default: the logon language)."},
 *     "job_class": {"type": "string", "enum": ["A", "B", "C"], "description": "create: the job class."},
 *     "target_server": {"type": "string", "description": "create, start: the application server the job runs on (default: any)."},
 *     "when": {"type": "string", "enum": ["immediately", "asap"], "description": "start: at once (BAPI_XBP_JOB_START_IMMEDIATELY, refused where no work process is free), or as soon as possible (BAPI_XBP_JOB_START_ASAP)."},
 *     "target_name": {"type": "string", "description": "copy: the copy's name (default: the job's)."}
 *   },
 *   "required": ["action"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result: action and route (rfc, the XBP interface; sql, the job tables), and logon where the run logged on to XBP (BAPI_XMI_LOGON) and off. list and log answer { jobs: [{ name, count, status, started?, ended?, user, client?, log?: [{ time, type, message, text, variables?, unread?, blank? }] or missing, empty? }], language?, incomplete? } stored job by job: each job (with its log, for log) a session resource of its own, an index resource listing each unit as { of, unit, holds, uri } (refused, the store's words, for a unit over the store's bound of one resource); the answer names the index in resources and next says to read it with ReadResource, counts gives the length of each list, stored the units stored, refused each unit the store refused. A log line's time is YYYY-MM-DD HH:MM:SS, message ID/number; over sql its text is built from T100 in E (language E), a line naming no message is answered blank as SAP answers it, one whose text could not be built carries its variables and unread; a job asked for in jobs that was not found is { name, count, missing }; incomplete is there only when an SQL read served fewer rows than SAP counts. status answers jobs the same way, each { name, count, status } or { name, count, missing }. spool is stored as one unit, { name, count, step, lines }; read as one, definition: { name, count, header, steps }, the header and each step as SAP gives them, their empty fields left out. A writing action stores its index alone and answers beside it { job: { name, count }, done }, create also step, copy also copy: the new job's { name, count }; where SAP refuses it the run fails with SAP's message.",
 *   "properties": {
 *     "action": {"type": "string"},
 *     "route": {"type": "string"},
 *     "logon": {"type": "string"},
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "language": {"type": "string"},
 *     "incomplete": {"type": "array"},
 *     "job": {"type": "object"},
 *     "done": {"type": "string"},
 *     "step": {"type": "integer"},
 *     "copy": {"type": "object"}
 *   },
 *   "required": ["action", "route"]
 * }
 * @purpose Lists background jobs (SM37) and reads their logs; over RFC through XBP it also reads, starts, stops, copies and deletes them.
 * @calls [HandlerGetData]
 * @calls WriteResource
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
 * @route rfc: rfc BAPI_XBP_JOB_SELECT, rfc BAPI_XBP_JOB_JOBLOG_READ, rfc BAPI_XBP_JOB_READ, rfc BAPI_XBP_JOB_STATUS_GET, rfc BAPI_XBP_JOB_SPOOLLIST_READ_20, rfc BAPI_XBP_JOB_OPEN, rfc BAPI_XBP_JOB_ADD_ABAP_STEP, rfc BAPI_XBP_JOB_CLOSE, rfc BAPI_XBP_JOB_START_IMMEDIATELY, rfc BAPI_XBP_JOB_START_ASAP, rfc BAPI_XBP_JOB_ABORT, rfc BAPI_XBP_DESCHEDULE_JOB, rfc BAPI_XBP_JOB_DELETE, rfc BAPI_XBP_JOB_COPY
 * @route sql: tool HandlerGetData; when list and log, read from the job tables
 * @kind onprem
 * @tables T100, TBTCO, TBTCJOBLOG0, TBTCJOBLOG1, TBTCJOBLOG2, TBTCJOBLOG3, TBTCJOBLOG4, TBTCJOBLOG5, TBTCJOBLOG6, TBTCJOBLOG7, TBTCJOBLOG8, TBTCJOBLOG9
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'background-jobs';

/** The units the result is stored in: one job (with its log, where read) each, a job's definition, or a spool list. */
const UNITS = {
  jobs: {
    list: true,
    unit: (job) => `job ${job.name} ${job.count}`,
    holds: (job) => `job ${job.name} ${job.count}${job.status === undefined ? '' : `, ${job.status}`}${job.started === undefined ? '' : `, started ${job.started}`}${job.log !== undefined ? `: ${job.log.length} log lines` : job.missing !== undefined ? `: ${action === 'log' ? 'no log, ' : ''}${oneLine(job.missing)}` : ''}`,
  },
  definition: {
    list: false,
    unit: (definition) => `definition ${definition.name} ${definition.count}`,
    holds: (definition) => `the definition of job ${definition.name} ${definition.count}: its header and ${definition.steps.length} steps`,
  },
  spool: {
    list: false,
    unit: (spool) => `spool ${spool.name} ${spool.count} step ${spool.step}`,
    holds: (spool) => `the spool list of job ${spool.name} ${spool.count}, step ${spool.step}: ${spool.lines.length} lines`,
  },
};

/**
 * The answer (the library README, "What a script answers"): the result
 * stored unit by unit, each unit of `UNITS` (a member of a list field, or a
 * whole field) a session resource of its own, so a broad read is never
 * refused whole by the store's bound of one resource; and an index of the
 * units, each with its resource's URI and a line saying what it holds. The
 * model is answered the index, the counts and the run's facts (its route,
 * the language of the texts). A unit the store refuses alone is named in `refused`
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
 * `column LIKE` for a value where * stands for any characters: a _ or a %
 * of the value is itself, not a wildcard of LIKE, behind the escape
 * character.
 */
function likePattern(column, value) {
  if (!value.includes('_') && !value.includes('%')) return `${column} LIKE ${literal(value.split('*').join('%'))}`;
  const pattern = [...value].map((character) => (character === '*' ? '%' : '_%#'.includes(character) ? `#${character}` : character));
  return `${column} LIKE ${literal(pattern.join(''))} ESCAPE '#'`;
}

/**
 * The job table's condition, as its parts: joined with blanks they are one
 * condition of the SQL read.
 */
function conditionParts() {
  const parts = [];
  if (named.length > 0) {
    named.forEach((job, at) => {
      const open = at === 0 ? '( ' : '';
      const close = at === named.length - 1 ? ' )' : ' OR';
      parts.push(`${open}( jobname = ${literal(job.name)} AND jobcount = ${literal(job.count)} )${close}`);
    });
  } else if (pattern.includes('*')) {
    parts.push(likePattern('jobname', pattern));
  } else {
    parts.push(`jobname = ${literal(pattern)}`);
  }
  if (from !== undefined) parts.push(`AND strtdate >= ${literal(from)}`);
  if (to !== undefined) parts.push(`AND strtdate <= ${literal(to)}`);
  if (user !== undefined) parts.push(`AND sdluname = ${literal(user)}`);
  if (statuses.length > 0) parts.push(`AND status IN ( ${statuses.map(literal).join(', ')} )`);
  return parts;
}

const COLUMNS = 'jobname, jobcount, status, strtdate, strttime, enddate, endtime, sdluname, authckman, joblog';

/** `YYYYMMDD` and `HHMMSS` as `YYYY-MM-DD HH:MM:SS`; nothing for an initial date. */
function momentOf(date, time) {
  const day = String(date ?? '').trim();
  if (day.length !== 8 || day === '00000000') return undefined;
  const clock = String(time ?? '').trim().padStart(6, '0');
  return `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)} ${clock.slice(0, 2)}:${clock.slice(2, 4)}:${clock.slice(4, 6)}`;
}

/** A job status letter in words, as SM37 names it. */
const STATUS = { P: 'scheduled', S: 'released', Y: 'ready', R: 'active', F: 'finished', A: 'cancelled' };

/** A job from its fields as text. */
function jobOf(name, count, status, startDate, startTime, endDate, endTime, scheduler, client) {
  const letter = String(status ?? '').trim();
  const job = { name, count: String(count ?? '').trim(), status: STATUS[letter] ?? letter };
  const started = momentOf(startDate, startTime);
  const ended = momentOf(endDate, endTime);
  if (started !== undefined) job.started = started;
  if (ended !== undefined) job.ended = ended;
  job.user = String(scheduler ?? '').trim();
  job.client = String(client ?? '').trim();
  return job;
}

/**
 * What a job whose log lies in TemSe is answered on the tables' way: the way
 * to it is the XBP interface, over RFC.
 */
const TEMSE =
  'its log lies in TemSe, outside the job log tables (TBTCJOBLOG0 to 9) read here; the way to it is this action over RFC, with BAPI_XBP_JOB_JOBLOG_READ on the allow list (the XBP interface; on a system without the default XBP logon, BAPI_XMI_LOGON too)';

/** The language of the texts built from T100 here: a script cannot know the logon language SAP builds them in. */
const LANGUAGE = 'E';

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

/** The incomplete reads, as the answer carries them: only where there is one. */
function short(lines) {
  return lines.length === 0 ? {} : { incomplete: lines };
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
  if (text === undefined) return { ...line, text: '', ...given, unread: `T100 holds no text of it in language ${LANGUAGE}` };
  return { ...line, text: messageText(text, variables).trimEnd() };
}

/**
 * The logs of `inTables`, each read from the job log table TBTCO names, by
 * job name and count, in line order, its texts from T100. A job whose table
 * the SQL read refuses is missing with the words. A read SAP counts more
 * rows of than came is said in `incomplete`.
 */
async function jobsBySql(inTables, incomplete) {
  const jobs = new Map();
  const rows = new Map();
  const byTable = new Map();
  for (const job of inTables) {
    const table = logTable(job.joblog);
    byTable.set(table, [...(byTable.get(table) ?? []), job]);
  }
  for (const [table, members] of byTable) {
    for (const piece of chunks(members, KEYS_PER_READ)) {
      const keys = piece.map((job) => `( jobname = ${literal(job.name)} AND jobcount = ${literal(job.count)} )`).join(' OR ');
      const sql = `SELECT jobname, jobcount, linenumber, enterdate, entertime, msgid, msgno, msgtype, msgv1, msgv2, msgv3, msgv4 ${JOBLOG_FROM[Number(table.slice(-1))]} WHERE ${keys}`;
      const read = await sqlRows(sql, piece.length * 20, 0, `the job logs (${table})`);
      if (read.refused !== undefined) {
        for (const job of piece) jobs.set(job, { ...job.answer, missing: read.refused });
        continue;
      }
      if (read.incomplete !== undefined) incomplete.push(read.incomplete);
      for (const job of piece) rows.set(job, read.rows.filter((row) => cell(row, 'JOBNAME') === job.name && cell(row, 'JOBCOUNT') === job.count));
    }
  }
  if (rows.size === 0) return { jobs };
  const texts = await messageTexts([...rows.values()].flat(), incomplete);
  for (const [job, lines] of rows) {
    const ordered = [...lines].sort((one, two) => Number(cell(one, 'LINENUMBER')) - Number(cell(two, 'LINENUMBER')));
    jobs.set(job, ordered.length === 0 ? { ...job.answer, missing: `TBTCO names ${logTable(job.joblog)} for its log, which holds no line of it` } : { ...job.answer, log: ordered.map((row) => lineOf(row, texts)) });
  }
  return { jobs, language: LANGUAGE };
}

/** The T100 texts of the messages `lines` name, in `LANGUAGE`, by `ID/NUMBER`; or `refused` with the words. */
async function messageTexts(lines, incomplete) {
  const keys = new Map();
  for (const row of lines) {
    const id = cell(row, 'MSGID');
    const number = cell(row, 'MSGNO');
    if (id !== '' && cell(row, 'MSGTYPE') !== '') keys.set(`${id}/${number}`, { id, number });
  }
  const map = new Map();
  for (const piece of chunks([...keys.values()], KEYS_PER_READ)) {
    const wantedKeys = piece.map((key) => `( arbgb = ${literal(key.id)} AND msgnr = ${literal(key.number)} )`).join(' OR ');
    const read = await sqlRows(`SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = ${literal(LANGUAGE)} AND ( ${wantedKeys} )`, piece.length, 0, 'the message texts (T100)');
    if (read.refused !== undefined) return { refused: read.refused };
    if (read.incomplete !== undefined) incomplete.push(read.incomplete);
    for (const row of read.rows) map.set(`${cell(row, 'ARBGB')}/${cell(row, 'MSGNR')}`, cell(row, 'TEXT'));
  }
  return { map };
}

/** Whether a job's name matches the pattern, as SQL's LIKE may match more. */
function wanted(job) {
  return pattern === undefined || matches(pattern, job.name);
}

/** The jobs found, and each job asked for by its name and count that was not, as missing. */
function withMissing(jobs, incomplete) {
  const none = from === undefined && to === undefined && user === undefined && statuses.length === 0 ? 'no such job' : 'no such job that meets the other conditions';
  const absent = named
    .filter((asked) => !jobs.some((job) => job.name === asked.name && job.count === asked.count))
    .map((asked) => ({ ...asked, missing: incomplete === undefined ? none : `not found, but ${incomplete}` }));
  return [...jobs, ...absent];
}

// ---- the XBP interface (RFC) ------------------------------------------------

/** The external user every XBP call names (BAPIXMLOGR-EXTUSER, 16 characters). */
const EXTERNAL_USER = 'MCP-ABAP-ADT';

/** The XMI logon a system without the default XBP logon asks for, and its end. */
const LOGON = 'BAPI_XMI_LOGON';
const LOGOFF = 'BAPI_XMI_LOGOFF';

/** The module each action calls over RFC. */
const MODULES = {
  list: ['BAPI_XBP_JOB_SELECT'],
  log: ['BAPI_XBP_JOB_SELECT', 'BAPI_XBP_JOB_JOBLOG_READ'],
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

/**
 * The modules an action needs over RFC; a log asked for by name and count
 * needs no selection.
 */
function needed(name) {
  return name === 'log' && pattern === undefined ? ['BAPI_XBP_JOB_JOBLOG_READ'] : MODULES[name];
}

/** Whether the XBP way is open for the action: every module it needs callable. */
const overRfc = needed(action).every(callable);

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
  if (loggedOn || !notLoggedOn(outputs.RETURN) || !callable(LOGON)) return outputs;
  const logon = await mcp.rfcCall(LOGON, { EXTCOMPANY: EXTERNAL_USER, EXTPRODUCT: EXTERNAL_USER, INTERFACE: 'XBP', VERSION: '3.0' });
  if (failed(logon.RETURN)) throw new Error(`${module} needs a logon to the XBP interface, and ${LOGON} refused it: ${returnWords(logon.RETURN)}; nothing was done`);
  loggedOn = true;
  return call();
}

/** The words of a refused call: SAP's message, and what XM/028 needs where the logon is not allowed. */
function refusal(module, given) {
  const words = `${module}: ${returnWords(given)}`;
  return notLoggedOn(given) ? `${words}; the system has no default XBP logon, and ${LOGON} is not on the allow list for this run to log on` : words;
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

/** A job from an XBP record of it (BAPIXMJOB, BP20JOB): as a TBTCO row reads. */
function jobOfRecord(record) {
  return jobOf(cell(record, 'JOBNAME'), cell(record, 'JOBCOUNT'), cell(record, 'STATUS'), cell(record, 'STRTDATE'), cell(record, 'STRTTIME'), cell(record, 'ENDDATE'), cell(record, 'ENDTIME'), cell(record, 'SDLUNAME'), cell(record, 'AUTHCKMAN'));
}

/** The status letters a selection keeps: the ones asked for, else all of them. */
const SELECTION_FLAGS = { P: 'PRELIM', S: 'SCHEDUL', Y: 'READY', R: 'RUNNING', F: 'FINISHED', A: 'ABORTED' };

/** The jobs BAPI_XBP_JOB_SELECT selects: by each name and count, or by the pattern and the other conditions. */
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
    const outputs = await xbp('BAPI_XBP_JOB_SELECT', { JOB_SELECT_PARAM: { ...job, ...conditions } });
    if (failed(outputs.RETURN)) {
      // No job meets the selection: SAP answers it as an error, with no job.
      const none = (outputs.JOB_HEAD ?? []).length === 0;
      if (none && !notLoggedOn(outputs.RETURN)) continue;
      throw new Error(refusal('BAPI_XBP_JOB_SELECT', outputs.RETURN));
    }
    // JOB_HEAD holds each job's header (BAPIXMJOB); SELECTED_JOBS its name and count alone.
    for (const record of outputs.JOB_HEAD ?? []) {
      const answer = jobOfRecord(record);
      if (!found.some((each) => each.name === answer.name && each.count === answer.count)) found.push(answer);
    }
  }
  return found.filter(wanted);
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

/** Each job's log, read with BAPI_XBP_JOB_JOBLOG_READ: its lines, or missing with SAP's words. */
async function logsByRfc(jobs) {
  const answered = [];
  for (const job of jobs) {
    const outputs = await xbp('BAPI_XBP_JOB_JOBLOG_READ', { JOBNAME: job.name, JOBCOUNT: job.count, PROT_NEW: 'X' });
    if (failed(outputs.RETURN)) {
      if (notLoggedOn(outputs.RETURN)) throw new Error(refusal('BAPI_XBP_JOB_JOBLOG_READ', outputs.RETURN));
      answered.push({ ...job, missing: refusal('BAPI_XBP_JOB_JOBLOG_READ', outputs.RETURN) });
    } else {
      answered.push({ ...job, log: (outputs.JOB_PROTOCOL_NEW ?? []).map(protocolLine) });
    }
  }
  return answered;
}

/** A job asked for by name and count, as an action on it answers it. */
const jobNamed = (job) => ({ name: job.name, count: job.count });

/** The run's actions over RFC: the answer of each. */
async function byRfc() {
  if (action === 'list' || action === 'log') {
    const jobs = pattern === undefined && action === 'log' ? named.map(jobNamed) : await selectedJobs();
    const listed = action === 'log' ? await logsByRfc(jobs) : jobs;
    return ({ action, route: 'rfc', jobs: withMissing(listed, undefined) });
  }
  if (action === 'status') {
    const jobs = [];
    for (const job of named) {
      const outputs = await xbp('BAPI_XBP_JOB_STATUS_GET', { JOBNAME: job.name, JOBCOUNT: job.count });
      if (failed(outputs.RETURN)) {
        if (notLoggedOn(outputs.RETURN)) throw new Error(refusal('BAPI_XBP_JOB_STATUS_GET', outputs.RETURN));
        jobs.push({ ...job, missing: refusal('BAPI_XBP_JOB_STATUS_GET', outputs.RETURN) });
      } else {
        const letter = String(outputs.STATUS ?? '').trim();
        jobs.push({ ...job, status: STATUS[letter] ?? letter });
      }
    }
    return { action, route: 'rfc', jobs };
  }
  if (action === 'read') {
    const outputs = await xbpDone('BAPI_XBP_JOB_READ', { JOBNAME: one.name, JOBCOUNT: one.count });
    return { action, route: 'rfc', definition: { ...one, header: filled(outputs.JOBHEAD), steps: (outputs.STEPS ?? []).map(filled) } };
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
    return ({ action, route: 'rfc', spool: { ...one, step, lines } });
  }
  if (action === 'create') return created();
  const words = {
    start: when === 'asap' ? 'started as soon as possible' : 'started at once',
    abort: 'cancelled',
    deschedule: 'descheduled: released no more, it waits as scheduled',
    delete: 'deleted, with its log',
  };
  const job = { JOBNAME: one.name, JOBCOUNT: one.count };
  if (action === 'start') {
    await xbpDone(MODULES.start[0], { ...job, TARGET_SERVER: targetServer ?? '' });
  } else if (action === 'copy') {
    const outputs = await xbpDone('BAPI_XBP_JOB_COPY', {
      SOURCE_JOBNAME: one.name,
      SOURCE_JOBCOUNT: one.count,
      ...(targetName === undefined ? {} : { TARGET_JOBNAME: targetName }),
      ...(step === undefined ? {} : { STEP_NUMBER: step }),
    });
    const copy = { name: targetName ?? one.name, count: String(outputs.TARGET_JOBCOUNT ?? '').trim() };
    return { action, route: 'rfc', job: one, copy, done: `copied as job ${copy.name} ${copy.count}, scheduled` };
  } else {
    await xbpDone(MODULES[action][0], job);
  }
  return { action, route: 'rfc', job: one, done: words[action] };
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
  return { action, route: 'rfc', job: { name: one.name, count }, step: Number(added.STEP_NUMBER ?? 1), done: 'created, scheduled: it runs once started' };
}

// ---- the job tables (SQL) ---------------------------------------------------

/** list and log from SAP's tables: the jobs from TBTCO and, for log, each log from its job log table. */
async function bySql() {
  const read = await sqlRows(`SELECT ${COLUMNS} FROM tbtco WHERE ${conditionParts().join(' ')}`, Math.max(named.length, 1), 0, 'the jobs (TBTCO)');
  if (read.refused !== undefined) {
    throw lacking('the jobs (TBTCO)', [`the SQL read (HandlerGetData: start the server with --enable-data-tools; ${read.refused})`, `${needed(action).join(' and ')} over RFC (an RFC destination with them on the allow list)`]);
  }
  const incomplete = read.incomplete === undefined ? [] : [read.incomplete];
  const listed = read.rows
    .map((row) => {
      const answer = jobOf(cell(row, 'JOBNAME'), cell(row, 'JOBCOUNT'), cell(row, 'STATUS'), cell(row, 'STRTDATE'), cell(row, 'STRTTIME'), cell(row, 'ENDDATE'), cell(row, 'ENDTIME'), cell(row, 'SDLUNAME'), cell(row, 'AUTHCKMAN'));
      return { name: answer.name, count: answer.count, joblog: cell(row, 'JOBLOG'), answer };
    })
    .filter((job) => wanted(job.answer));
  if (action === 'list') {
    return ({ action, route: 'sql', jobs: withMissing(listed.map((job) => job.answer), read.incomplete), ...short(incomplete) });
  }

  // The logs SAP keeps in its job log tables, and those TBTCO says have no line.
  const fromTables = await jobsBySql(listed.filter((job) => logTable(job.joblog) !== undefined), incomplete);
  const done = new Map(fromTables.jobs);
  for (const job of listed) {
    if (job.joblog === '') done.set(job, { ...job.answer, missing: 'TBTCO names no job log for it' });
    else if (job.joblog.startsWith(TRIVIAL)) done.set(job, { ...job.answer, log: [], empty: 'TBTCO marks its job log trivial (TRIV): no line of it is stored' });
  }

  // A log in TemSe (any other TBTCO-JOBLOG) is not in a table: the job says
  // so and names the way to it, which the tables do not give. That way:
  // BAPI_XBP_JOB_JOBLOG_READ (l.174) calls BP_JOBLOG_READ, whose LBTCHF08
  // read_joblog_from_other (l.246) reads it with COMMON_LOG_READ_T100 (l.263).
  for (const job of listed) {
    if (!done.has(job)) done.set(job, { ...job.answer, missing: TEMSE });
  }
  const jobs = listed.map((job) => done.get(job));
  const language = fromTables.language === undefined ? {} : { language: fromTables.language };
  return ({ action, route: 'sql', jobs: withMissing(jobs, read.incomplete), ...language, ...short(incomplete) });
}

// ---- the run ----------------------------------------------------------------

if (!overRfc && !selecting) {
  throw lacking(action, [`${needed(action).join(' and ')} over RFC (an RFC destination with ${needed(action).length === 1 ? 'it' : 'them'} on the allow list): ${action} has no other way`]);
}

/** The XBP logon the run took, ended: what the answer says of it. */
async function loggedOff() {
  if (!callable(LOGOFF)) return `logged on to XBP 3.0 (${LOGON}); ${LOGOFF} is not on the allow list, so the logon ended with the run's RFC conversation`;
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
  answer = await stored(overRfc ? await byRfc() : await bySql());
} catch (thrown) {
  failure = thrown;
}
const logon = loggedOn ? await loggedOff() : undefined;
if (failure !== undefined) {
  if (logon !== undefined && failure instanceof Error) failure.message = `${failure.message} (${logon})`;
  throw failure;
}
return logon === undefined ? answer : { ...answer, logon };

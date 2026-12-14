/**
 * @summary Reads background jobs (SM37) and their job logs, which no tool
 * reads: the jobs from the job table TBTCO, by name (a * pattern), start
 * date, user and status, or as named; then each job's log lines with
 * BP_JOBLOG_READ, inside a temporary helper class it creates in $TMP, runs
 * and deletes at the end, also when a step failed. The job list is read
 * with the SQL read where the server serves it (no class is created when
 * no job matches), else by the helper class itself.
 * @arg [jobs] object[] The jobs, each { name, count }: the job name and its job count, as SM37 shows them.
 * @arg [name] string A job name, or a pattern with * for any characters; every run of the matching jobs is read.
 * @arg [from] string The earliest start date, YYYY-MM-DD.
 * @arg [to] string The latest start date, YYYY-MM-DD.
 * @arg [user] string The user who scheduled the job.
 * @arg [status] string The job status letters to keep: P scheduled, S released, Y ready, R active, F finished, A cancelled (for example FA).
 * @arg [package] string The package the helper class is created in (default $TMP; on a cloud system, which has no $TMP, your own package).
 * @arg [transport] string The transport request for a package that is not local.
 * @returns { resources, next, route?, class_name?, deleted? }: the result is stored whole as one session resource, JSON { jobs: [{ name, count, status, started?, ended?, user, client, log: [{ time, type, message, text }] or missing }], route, class_name?, deleted? }: the jobs found, each with its log lines (time YYYY-MM-DD HH:MM:SS, the message type, the message as ID/number, its text), or why its log was not read; route is sql+helper-class or helper-class; class_name is the helper class, deleted. The answer names that resource in resources with a line saying what it holds, and next says to read it with ReadResource; the route and the helper class are answered beside.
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
  const holds = `${result.jobs.length} jobs, each with its log lines or why its log was not read`;
  const answer = await mcp.call(
    'WriteResource',
    { kind: 'transfer', text: JSON.stringify(result), description: `read-job-logs / ${holds}`, mime_type: 'application/json' },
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

const named = [];
for (const [at, each] of (args.jobs ?? []).entries()) {
  const name = String(each?.name ?? '');
  const count = String(each?.count ?? '').trim();
  if (!literalText(name, 32)) throw new Error(`jobs[${at}]: name must be a job name, at most 32 characters, no quote`);
  if (count.length !== 8 || ![...count].every((character) => character >= '0' && character <= '9')) {
    throw new Error(`jobs[${at}]: count must be the job count, 8 digits`);
  }
  named.push({ name, count });
}
const pattern = args.name === undefined ? undefined : String(args.name);
if (pattern !== undefined && !literalText(pattern, 32)) throw new Error('name must be a job name or a pattern with *, at most 32 characters, no quote');
if ((pattern === undefined) === (named.length === 0)) throw new Error('give jobs or name, one of them');
const from = dateOf(args.from, 'from');
const to = dateOf(args.to, 'to');
const user = args.user === undefined ? undefined : String(args.user).trim().toUpperCase();
if (user !== undefined && !literalText(user, 12)) throw new Error('user must be a user name, at most 12 characters');
const statuses = args.status === undefined ? [] : [...new Set(String(args.status).toUpperCase())];
for (const status of statuses) {
  if (!'PSYRFAZ'.includes(status)) throw new Error('status holds job status letters: P, S, Y, R, F, A, Z');
}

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

/**
 * The job table's condition, the same in the SQL read and in ABAP SQL, as
 * its parts: joined with blanks it is one condition, and in the helper
 * class each part is a line of its own, so no source line grows long.
 */
function conditionParts() {
  const parts = [];
  if (named.length > 0) {
    named.forEach((job, at) => {
      const open = at === 0 ? '( ' : '';
      const close = at === named.length - 1 ? ' )' : ' OR';
      parts.push(`${open}( jobname = '${job.name}' AND jobcount = '${job.count}' )${close}`);
    });
  } else if (pattern.includes('*')) {
    parts.push(`jobname LIKE '${pattern.split('*').join('%')}'`);
  } else {
    parts.push(`jobname = '${pattern}'`);
  }
  if (from !== undefined) parts.push(`AND strtdate >= '${from}'`);
  if (to !== undefined) parts.push(`AND strtdate <= '${to}'`);
  if (user !== undefined) parts.push(`AND sdluname = '${user}'`);
  if (statuses.length > 0) parts.push(`AND status IN ( ${statuses.map((status) => `'${status}'`).join(', ')} )`);
  return parts;
}

const COLUMNS = 'jobname, jobcount, status, strtdate, strttime, enddate, endtime, sdluname, authckman';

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

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RJL:';

/**
 * The helper class: the jobs `listed` (or, with none, those its own SELECT
 * of TBTCO finds, each written as an H line), each job's log read with
 * BP_JOBLOG_READ and written as `J<index>;<subrc>` and its L lines.
 */
function helperSource(className, listed) {
  const lower = className.toLowerCase();
  const fill =
    listed === undefined
      ? [
          `    SELECT ${COLUMNS} FROM tbtco`,
          '      WHERE',
          ...conditionParts().map((part) => `        ${part}`),
          '      INTO CORRESPONDING FIELDS OF TABLE @jobs.',
          '    LOOP AT jobs INTO job.',
          `      out->write( |${MARK}H{ job-jobcount };{ job-status };{ job-strtdate };{ job-strttime };{ job-enddate };{ job-endtime };{ job-sdluname };{ job-authckman };{ job-jobname }| ).`,
          '    ENDLOOP.',
        ]
      : listed.map((job) => `    APPEND VALUE #( jobname = '${job.name}' jobcount = '${job.count}' authckman = '${job.client}' ) TO jobs.`);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    '    DATA jobs TYPE STANDARD TABLE OF tbtco WITH DEFAULT KEY.',
    '    DATA job TYPE tbtco.',
    '    DATA log TYPE STANDARD TABLE OF tbtc5 WITH DEFAULT KEY.',
    '    DATA entry TYPE tbtc5.',
    '    DATA index TYPE i.',
    ...fill,
    '    LOOP AT jobs INTO job.',
    '      index = sy-tabix - 1.',
    '      CLEAR log.',
    "      CALL FUNCTION 'BP_JOBLOG_READ'",
    '        EXPORTING client = job-authckman jobcount = job-jobcount jobname = job-jobname',
    '        TABLES joblogtbl = log',
    '        EXCEPTIONS cant_read_joblog = 1 jobcount_missing = 2 joblog_does_not_exist = 3 joblog_is_empty = 4',
    '                   joblog_name_missing = 5 jobname_missing = 6 job_does_not_exist = 7 OTHERS = 8.',
    `      out->write( |${MARK}J{ index };{ sy-subrc }| ).`,
    '      LOOP AT log INTO entry.',
    `        out->write( |${MARK}L{ entry-enterdate };{ entry-entertime };{ entry-msgtype };{ entry-msgid };{ entry-msgno };{ entry-text }| ).`,
    '      ENDLOOP.',
    '    ENDLOOP.',
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** BP_JOBLOG_READ's exceptions, by sy-subrc. */
const REFUSALS = {
  1: 'the job log cannot be read',
  2: 'the job count is missing',
  3: 'the job has no job log',
  4: 'the job log is empty',
  5: 'the job log name is missing',
  6: 'the job name is missing',
  7: 'no such job',
  8: 'BP_JOBLOG_READ failed',
};

/** The jobs and their logs the class wrote, onto `listed` (or the H lines); no end mark is an error. */
function readOutput(output, listed) {
  const jobs = listed === undefined ? [] : listed.map((job) => ({ ...job.answer }));
  let current;
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('H')) {
      const fields = rest.slice(1).split(';');
      const name = fields.slice(8).join(';');
      jobs.push(jobOf(name, fields[0], fields[1], fields[2], fields[3], fields[4], fields[5], fields[6], fields[7]));
    } else if (rest.startsWith('J')) {
      const [index, subrc] = rest.slice(1).split(';');
      current = jobs[Number(index)];
      if (current === undefined) continue;
      if (subrc.trim() === '0') current.log = [];
      else current.missing = REFUSALS[Number(subrc)] ?? `BP_JOBLOG_READ answered sy-subrc ${subrc}`;
    } else if (rest.startsWith('L') && current?.log !== undefined) {
      const fields = rest.slice(1).split(';');
      current.log.push({
        time: momentOf(fields[0], fields[1]) ?? '',
        type: String(fields[2] ?? '').trim(),
        message: `${String(fields[3] ?? '').trim()}/${String(fields[4] ?? '').trim()}`,
        text: fields.slice(5).join(';').trimEnd(),
      });
    } else if (rest.startsWith('END')) {
      ended = true;
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  return jobs;
}

/** Drops what a LIKE matched beyond the * pattern (an _ in the name matches any character there). */
function wanted(job) {
  return pattern === undefined || matches(pattern, job.name);
}

const rows = await sqlRows(`SELECT ${COLUMNS} FROM tbtco WHERE ${conditionParts().join(' ')}`, Math.max(named.length, 1), 0);
const className = helperName('RJL');
if (rows === undefined) {
  const jobs = await inHelperClass(className, helperSource(className, undefined), 'Temporary: reads job logs', (output) => readOutput(output, undefined));
  return stored({ jobs: jobs.filter(wanted), route: 'helper-class', class_name: className, deleted: true });
}
const listed = rows
  .map((row) => {
    const answer = jobOf(cell(row, 'JOBNAME'), cell(row, 'JOBCOUNT'), cell(row, 'STATUS'), cell(row, 'STRTDATE'), cell(row, 'STRTTIME'), cell(row, 'ENDDATE'), cell(row, 'ENDTIME'), cell(row, 'SDLUNAME'), cell(row, 'AUTHCKMAN'));
    return { name: answer.name, count: answer.count, client: answer.client, answer };
  })
  .filter((job) => wanted(job.answer));
if (listed.length === 0) return stored({ jobs: [], route: 'sql' });
const jobs = await inHelperClass(className, helperSource(className, listed), 'Temporary: reads job logs', (output) => readOutput(output, listed));
return stored({ jobs, route: 'sql+helper-class', class_name: className, deleted: true });

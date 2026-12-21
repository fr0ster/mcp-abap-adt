/**
 * @script read-job-logs
 * @description Reads background jobs (SM37) with their logs, which ADT does not serve;
 * stores each in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads background jobs (SM37) and their job logs, which ADT does not serve: the jobs from the job table TBTCO, by name (a * pattern), start date, user and status, or as named; then each job's log lines with BP_JOBLOG_READ, inside a temporary helper class, only where the server allows temporary objects (--allow-temporary-objects; else it says so and creates nothing): created in the package and under the name the server gives, run and deleted at the end, also when a step failed. Where the run's RFC destination allows BAPI_XBP_JOB_JOBLOG_READ, each log is read with it directly, no class created. The job list is read with the SQL read where the server serves it (no class is created when no job matches), else by the helper class itself. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RJL_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there.",
 *   "properties": {
 *     "jobs": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "count": {"type": "string"}}, "required": ["name", "count"]}, "description": "The jobs, each { name, count }: the job name and its job count, as SM37 shows them."},
 *     "name": {"type": "string", "description": "A job name, or a pattern with * for any characters (_ and % in it are themselves); every run of the matching jobs is read."},
 *     "from": {"type": "string", "description": "The earliest start date, YYYY-MM-DD."},
 *     "to": {"type": "string", "description": "The latest start date, YYYY-MM-DD."},
 *     "user": {"type": "string", "description": "The user who scheduled the job."},
 *     "status": {"type": "string", "description": "The job status letters to keep: P scheduled, S released, Y ready, R active, F finished, A cancelled (for example FA)."}
 *   },
 *   "anyOf": [{"required": ["jobs"]}, {"required": ["name"]}]
 * }
 * @output {
 *   "type": "object",
 *   "description": "The result, JSON { jobs: [{ name, count, status, started?, ended?, user, client, log: [{ time, type, message, text }] or missing }], route, class_name?, deleted?, delete_failed?, incomplete? }: the jobs found, each with its log lines (time YYYY-MM-DD HH:MM:SS, the message type, the message as ID/number, its text), or why its log was not read; a job asked for in jobs that was not found is { name, count, missing }; route is sql (no job found), sql+rfc, sql+helper-class or helper-class; class_name is the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. It is stored unit by unit, each job with its log a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with ReadResource; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result (the route, the helper class) are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "route": {"type": "string"},
 *     "class_name": {"type": "string"},
 *     "deleted": {"type": "boolean"},
 *     "delete_failed": {"type": "string"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored"]
 * }
 * @purpose Reads background jobs (SM37) with their job logs, by job, name pattern, start date, user and status.
 * @calls [HandlerCreate]
 * @calls [HandlerLock]
 * @calls [HandlerUpdate]
 * @calls [HandlerActivate]
 * @calls [HandlerProfileRun]
 * @calls [HandlerDelete]
 * @calls [HandlerGetData]
 * @calls WriteResource
 * @rfc [BAPI_XBP_JOB_JOBLOG_READ]
 * @route sql+rfc: tool HandlerGetData, rfc BAPI_XBP_JOB_JOBLOG_READ
 * @route sql+helper-class: tool HandlerGetData, temporary-class
 * @route helper-class: temporary-class
 * @kind onprem
 * @tables TBTCO
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its resources' descriptions name it. */
const SCRIPT = 'read-job-logs';

/** The units the result is stored in: one job with its log, each. */
const UNITS = {
  jobs: {
    list: true,
    unit: (job) => `job ${job.name} ${job.count}`,
    holds: (job) => `job ${job.name} ${job.count}${job.status === undefined ? '' : `, ${job.status}`}${job.started === undefined ? '' : `, started ${job.started}`}: ${job.log === undefined ? `no log, ${oneLine(job.missing ?? 'not read')}` : `${job.log.length} log lines`}`,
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
  const name = String(each?.name ?? '').trimEnd();
  const count = String(each?.count ?? '').trim();
  if (!literalText(name, 32)) throw new Error(`jobs[${at}]: name must be a job name, at most 32 characters, no quote`);
  if (count.length !== 8 || ![...count].every((character) => character >= '0' && character <= '9')) {
    throw new Error(`jobs[${at}]: count must be the job count, 8 digits`);
  }
  if (!named.some((job) => job.name === name && job.count === count)) named.push({ name, count });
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
      : listed.map((job) => `    APPEND VALUE #( jobname = ${literal(job.name)} jobcount = ${literal(job.count)} authckman = ${literal(job.client)} ) TO jobs.`);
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
      const name = fields.slice(8).join(';').trimEnd();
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

/** The module that reads a job's log over RFC where allowed. */
const JOBLOG = 'BAPI_XBP_JOB_JOBLOG_READ';

/** The user the module records for its calls (XBP's external user, CHAR 16). */
const EXTERNAL_USER = 'MCP-ABAP-ADT';

/**
 * The jobs `listed`, each with its log read by the module over the run's RFC
 * conversation, one call a job in turn; a job whose log it refuses is
 * missing with the module's words.
 */
async function jobsByRfc(listed) {
  const plain = (value) => String(value ?? '').trim();
  const jobs = [];
  for (const job of listed) {
    const outputs = await mcp.rfcCall(JOBLOG, { JOBNAME: job.name, JOBCOUNT: job.count, EXTERNAL_USER_NAME: EXTERNAL_USER, PROT_NEW: 'X' });
    const answer = outputs.RETURN ?? {};
    if ('EA'.includes(plain(answer.TYPE)) && plain(answer.TYPE) !== '') {
      jobs.push({ ...job.answer, missing: `${JOBLOG} refused: ${plain(answer.ID)}/${plain(answer.NUMBER)} ${plain(answer.MESSAGE)}` });
      continue;
    }
    const log = (outputs.JOB_PROTOCOL_NEW ?? []).map((entry) => ({
      time: momentOf(entry.ENTERDATE, entry.ENTERTIME) ?? '',
      type: plain(entry.MSGTYPE),
      message: `${plain(entry.MSGID)}/${plain(entry.MSGNO)}`,
      text: String(entry.TEXT ?? '').trimEnd(),
    }));
    jobs.push({ ...job.answer, log });
  }
  return jobs;
}

/** Whether a job's name matches the pattern, the same way on every route. */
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

const read = await sqlRows(`SELECT ${COLUMNS} FROM tbtco WHERE ${conditionParts().join(' ')}`, Math.max(named.length, 1), 0, 'the jobs (TBTCO)');
const className = helperName('RJL');
if (read.refused !== undefined) {
  if (!temporary.allowed) throw lacking('the jobs (TBTCO)', ['the SQL read (HandlerGetData: start the server with --enable-data-tools)', HELPER_WAY]);
  const { result: jobs, helper } = await inHelperClass(className, helperSource(className, undefined), 'Temporary: reads job logs', (output) => readOutput(output, undefined));
  return stored({ jobs: withMissing(jobs.filter(wanted)), route: 'helper-class', ...helper });
}
const short = read.incomplete === undefined ? {} : { incomplete: [read.incomplete] };
const listed = read.rows
  .map((row) => {
    const answer = jobOf(cell(row, 'JOBNAME'), cell(row, 'JOBCOUNT'), cell(row, 'STATUS'), cell(row, 'STRTDATE'), cell(row, 'STRTTIME'), cell(row, 'ENDDATE'), cell(row, 'ENDTIME'), cell(row, 'SDLUNAME'), cell(row, 'AUTHCKMAN'));
    return { name: answer.name, count: answer.count, client: answer.client, answer };
  })
  .filter((job) => wanted(job.answer));
if (listed.length === 0) return stored({ jobs: withMissing([], read.incomplete), route: 'sql', ...short });
if (callable(JOBLOG)) return stored({ jobs: withMissing(await jobsByRfc(listed), read.incomplete), route: 'sql+rfc', ...short });
if (!temporary.allowed) throw lacking('the job logs', [`${JOBLOG} over RFC (an RFC destination whose allow list holds it)`, HELPER_WAY]);
const { result: jobs, helper } = await inHelperClass(className, helperSource(className, listed), 'Temporary: reads job logs', (output) => readOutput(output, listed));
return stored({ jobs: withMissing(jobs, read.incomplete), route: 'sql+helper-class', ...short, ...helper });

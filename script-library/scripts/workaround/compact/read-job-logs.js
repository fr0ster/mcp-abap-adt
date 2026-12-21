/**
 * @script read-job-logs
 * @description Reads background jobs (SM37) with their logs, which ADT does not serve;
 * stores each in a session resource, returns the index and counts.
 * @input {
 *   "type": "object",
 *   "description": "Reads background jobs (SM37) and their job logs, which ADT does not serve, with the SQL read where the server serves it (--enable-data-tools; else it says so): the jobs from the job table TBTCO, by name (a * pattern), start date, user and status, or as named. A log SAP keeps in its job log tables (TBTCO-JOBLOG DB<n>) is read from TBTCJOBLOG<n>, line by line, each text built from T100 as BP_JOBLOG_READ builds it, in English (E: a script cannot know the logon language); a log TBTCO marks trivial (TRIV) has no stored line; a job for which TBTCO names none has no log. A log in TemSe (any other) is not in a table: the job says so and names the way to it (BAPI_XBP_JOB_JOBLOG_READ over RFC), which this read does not take. Creates nothing; no RFC.",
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
 *   "description": "The result, JSON { jobs: [{ name, count, status, started?, ended?, user, client, log: [{ time, type, message, text, variables?, unread?, blank? }] or missing, empty? }], route, language?, incomplete? }: the jobs found, each with its log lines (time YYYY-MM-DD HH:MM:SS, the message type, the message as ID/number, its text; a line whose text could not be built carries its variables and unread, why, and a stored line that names no message is answered as SAP answers it, no message and no text, with blank saying so), or why its log was not read; empty says a log TBTCO marks trivial has no stored line; a job asked for in jobs that was not found is { name, count, missing }; route is sql, the one route (the job log tables); language is the language of the texts built, E, where a log was read; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. It is stored unit by unit, each job with its log a session resource of its own, and an index resource lists each unit as { of, unit, holds, uri }: the result's field it belongs to, its name, a line saying what it holds, its resource; a unit the store refuses for its bound of one resource is listed with refused, the store's words, and the other units are stored. The answer names the index in resources (in parts, each listing its first to last unit, where the store refuses it whole) and next says to read it with ReadResource; counts gives the length of each list, stored the units stored, refused each unit the store refused with its words; the other facts of the result (the route, the language) are answered beside.",
 *   "properties": {
 *     "stored_in": {"type": "string"},
 *     "resources": {"type": "array"},
 *     "next": {"type": "array"},
 *     "counts": {"type": "object"},
 *     "stored": {"type": "integer"},
 *     "refused": {"type": "array"},
 *     "route": {"type": "string"},
 *     "language": {"type": "string"},
 *     "incomplete": {"type": "array"}
 *   },
 *   "required": ["stored_in", "resources", "next", "counts", "stored"]
 * }
 * @calls [HandlerGetData]
 * @calls WriteResource
 * @kind onprem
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
 * What a job whose log lies in TemSe is answered: the way to it, over RFC
 * with the XBP interface, is job management's, not this read's.
 */
const TEMSE =
  'its log lies in TemSe, outside the job log tables (TBTCJOBLOG0 to 9) this read takes; the way to it is BAPI_XBP_JOB_JOBLOG_READ over RFC (the XBP interface; on a system without the default XBP logon, BAPI_XMI_LOGON first)';

/** The language of the texts built from T100 here: a script cannot know the logon language SAP builds them in. */
const LANGUAGE = 'E';

/** How TBTCO-JOBLOG starts for a job whose log holds no stored line. */
const TRIVIAL = 'TRIV';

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
      const sql = `SELECT jobname, jobcount, linenumber, enterdate, entertime, msgid, msgno, msgtype, msgv1, msgv2, msgv3, msgv4 FROM ${table.toLowerCase()} WHERE ${keys}`;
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

const read = await sqlRows(`SELECT ${COLUMNS} FROM tbtco WHERE ${conditionParts().join(' ')}`, Math.max(named.length, 1), 0, 'the jobs (TBTCO)');
if (read.refused !== undefined) throw lacking('the jobs (TBTCO)', [`the SQL read (HandlerGetData: start the server with --enable-data-tools; ${read.refused})`]);
const incomplete = read.incomplete === undefined ? [] : [read.incomplete];
const listed = read.rows
  .map((row) => {
    const answer = jobOf(cell(row, 'JOBNAME'), cell(row, 'JOBCOUNT'), cell(row, 'STATUS'), cell(row, 'STRTDATE'), cell(row, 'STRTTIME'), cell(row, 'ENDDATE'), cell(row, 'ENDTIME'), cell(row, 'SDLUNAME'), cell(row, 'AUTHCKMAN'));
    return { name: answer.name, count: answer.count, joblog: cell(row, 'JOBLOG'), answer };
  })
  .filter((job) => wanted(job.answer));

// The logs SAP keeps in its job log tables, and those TBTCO says have no line.
const fromTables = await jobsBySql(listed.filter((job) => logTable(job.joblog) !== undefined), incomplete);
const done = new Map(fromTables.jobs);
for (const job of listed) {
  if (job.joblog === '') done.set(job, { ...job.answer, missing: 'TBTCO names no job log for it' });
  else if (job.joblog.startsWith(TRIVIAL)) done.set(job, { ...job.answer, log: [], empty: 'TBTCO marks its job log trivial (TRIV): no line of it is stored' });
}

// A log in TemSe (any other TBTCO-JOBLOG) is not in a table: the job says
// so and names the way to it, which this read does not take. That way:
// BAPI_XBP_JOB_JOBLOG_READ (l.174) calls BP_JOBLOG_READ, whose LBTCHF08
// read_joblog_from_other (l.246) reads it with COMMON_LOG_READ_T100 (l.263).
for (const job of listed) {
  if (!done.has(job)) done.set(job, { ...job.answer, missing: TEMSE });
}
const jobs = listed.map((job) => done.get(job));
const language = fromTables.language === undefined ? {} : { language: fromTables.language };
return stored({ jobs: withMissing(jobs, read.incomplete), route: 'sql', ...language, ...short(incomplete) });

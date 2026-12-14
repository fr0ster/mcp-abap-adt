/**
 * @summary Reads the table keys of transport requests (E071K: which entries
 * of a table, a view or a customizing object a request carries), which no
 * tool reads — the transport tools name such an entry, never its keys. A
 * request is read with its tasks. With the SQL read served it reads the
 * request tables (E070, E071K) and creates nothing; else the same SELECT
 * runs inside a temporary helper class it creates in $TMP, runs and deletes
 * at the end, also when a step failed.
 * @arg requests string[] The transport requests or tasks.
 * @arg [package] string The package the helper class is created in, when one is needed (default $TMP; on a cloud system, which has no $TMP, your own package).
 * @arg [transport] string The transport request for a package that is not local.
 * @returns { resources, next, route?, class_name?, deleted? }: the result is stored whole as one session resource, JSON { requests: [{ request, keys: [{ task?, pgmid, object, name, master_type, master_name, view?, function?, language?, key }] } or { request, missing }], route, class_name?, deleted? }: each request as asked, with the keys of itself and its tasks (task names the task a key sits in; key is the table key, * a generic one); missing says it is not in the system; route is sql or helper-class, and class_name the helper class, deleted. The answer names that resource in resources with a line saying what it holds, and next says to read it with ReadResource; the route and the helper class are answered beside.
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
  const holds = `the table keys of ${result.requests.length} requests and their tasks, or why a request is missing`;
  const answer = await mcp.call(
    'WriteResource',
    { kind: 'transfer', text: JSON.stringify(result), description: `read-transport-keys / ${holds}`, mime_type: 'application/json' },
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

/** Whether `text` holds only upper-case letters and digits, and is not empty. */
function plainNumber(text) {
  if (text === '' || text.length > 20) return false;
  for (const character of text) {
    if (!((character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9'))) return false;
  }
  return true;
}

const requests = [];
for (const [at, each] of (args.requests ?? []).entries()) {
  const number = String(each ?? '').trim().toUpperCase();
  if (!plainNumber(number)) throw new Error(`requests[${at}] must be a transport request or task: letters and digits`);
  if (!requests.includes(number)) requests.push(number);
}
if (requests.length === 0) throw new Error('requests must name a transport request or task, at least one');

const pkg = String(args.package ?? '$TMP').toUpperCase();
const transport = args.transport === undefined ? {} : { transport_request: String(args.transport).toUpperCase() };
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

// ---- the keys ------------------------------------------------------------------

/** A key row as answered, from its fields as text; `task` only when the key sits in a task of the request. */
function keyOf(request, owner, pgmid, object, name, masterType, masterName, view, objfunc, language, tabkey) {
  const key = {};
  if (owner !== request) key.task = owner;
  key.pgmid = pgmid;
  key.object = object;
  key.name = name;
  key.master_type = masterType;
  key.master_name = masterName;
  if (view !== '') key.view = view;
  if (objfunc !== '') key.function = objfunc;
  if (language !== '') key.language = language;
  key.key = tabkey;
  return key;
}

/** The requests as answered, from the request rows (E070) and the key rows (E071K with their request's parent). */
function answersOf(headers, keys) {
  const known = new Set(headers.map((row) => cell(row, 'TRKORR')));
  return requests.map((request) => {
    if (!known.has(request)) return { request, missing: 'no such request or task' };
    const mine = keys
      .filter((row) => cell(row, 'TRKORR') === request || cell(row, 'STRKORR') === request)
      .sort((first, second) => {
        const owner = cell(first, 'TRKORR').localeCompare(cell(second, 'TRKORR'));
        return owner !== 0 ? owner : Number(cell(first, 'AS4POS')) - Number(cell(second, 'AS4POS'));
      });
    return {
      request,
      keys: mine.map((row) =>
        keyOf(request, cell(row, 'TRKORR'), cell(row, 'PGMID'), cell(row, 'OBJECT'), cell(row, 'OBJNAME'), cell(row, 'MASTERTYPE'), cell(row, 'MASTERNAME'), cell(row, 'VIEWNAME'), cell(row, 'OBJFUNC'), cell(row, 'LANG'), cell(row, 'TABKEY')),
      ),
    };
  });
}

/** The requests' list as SQL writes it, in pieces of a line each. */
function listParts() {
  return requests.map((number, at) => `'${number}'${at === requests.length - 1 ? '' : ','}`);
}

const HEADERS = 'SELECT trkorr, strkorr FROM e070';
const KEYS =
  'SELECT k~trkorr, h~strkorr, k~as4pos, k~pgmid, k~object, k~objname, k~mastertype, k~mastername, k~viewname, k~objfunc, k~lang, k~tabkey FROM e071k AS k INNER JOIN e070 AS h ON h~trkorr = k~trkorr';

/** The keys by SQL: undefined where the server reads no SQL. */
async function bySql() {
  const list = listParts().join(' ');
  const [headers, keys] = await Promise.all([
    sqlRows(`${HEADERS} WHERE trkorr IN ( ${list} ) OR strkorr IN ( ${list} )`, requests.length * 2, 0),
    sqlRows(`${KEYS} WHERE k~trkorr IN ( ${list} ) OR h~strkorr IN ( ${list} )`, requests.length * 20, 1 % parallel),
  ]);
  if (headers === undefined || keys === undefined) return undefined;
  return answersOf(headers, keys);
}

/** The marker before each line the class writes: lines are told from the run's own text by it. */
const MARK = 'RTK:';

/** The key fields a K line carries, in order, the table key last. */
const KEY_FIELDS = ['TRKORR', 'STRKORR', 'AS4POS', 'PGMID', 'OBJECT', 'OBJNAME', 'MASTERTYPE', 'MASTERNAME', 'VIEWNAME', 'OBJFUNC', 'LANG', 'TABKEY'];

/**
 * The helper class: the same two SELECTs as the SQL read, each request row
 * written as `H<trkorr>;<strkorr>` and each key row as a K line of
 * KEY_FIELDS.
 */
function helperSource(className) {
  const lower = className.toLowerCase();
  const list = listParts().map((part) => `        ${part}`);
  const placed = KEY_FIELDS.map((field) => `{ key-${field.toLowerCase()} }`);
  return [
    `CLASS ${lower} DEFINITION PUBLIC FINAL CREATE PUBLIC.`,
    '  PUBLIC SECTION.',
    '    INTERFACES if_oo_adt_classrun.',
    'ENDCLASS.',
    '',
    `CLASS ${lower} IMPLEMENTATION.`,
    '  METHOD if_oo_adt_classrun~main.',
    `    ${HEADERS}`,
    '      WHERE trkorr IN (',
    ...list,
    '      ) OR strkorr IN (',
    ...list,
    '      ) INTO TABLE @DATA(headers).',
    '    LOOP AT headers INTO DATA(header).',
    `      out->write( |${MARK}H{ header-trkorr };{ header-strkorr }| ).`,
    '    ENDLOOP.',
    '    SELECT k~trkorr, h~strkorr, k~as4pos, k~pgmid, k~object, k~objname, k~mastertype, k~mastername,',
    '           k~viewname, k~objfunc, k~lang, k~tabkey',
    '      FROM e071k AS k INNER JOIN e070 AS h ON h~trkorr = k~trkorr',
    '      WHERE k~trkorr IN (',
    ...list,
    '      ) OR h~strkorr IN (',
    ...list,
    '      ) INTO TABLE @DATA(keys).',
    '    LOOP AT keys INTO DATA(key).',
    `      out->write( |${MARK}K${placed.slice(0, 6).join(';')}|`,
    `        && |;${placed.slice(6).join(';')}| ).`,
    '    ENDLOOP.',
    `    out->write( |${MARK}END| ).`,
    '  ENDMETHOD.',
    'ENDCLASS.',
  ].join('\n');
}

/** The requests and their keys the class wrote; no end mark is an error. */
function readOutput(output) {
  const headers = [];
  const keys = [];
  let ended = false;
  for (const raw of output.split('\n')) {
    const at = raw.indexOf(MARK);
    if (at === -1) continue;
    const rest = raw.slice(at + MARK.length);
    if (rest.startsWith('END')) {
      ended = true;
    } else if (rest.startsWith('H')) {
      const [trkorr, strkorr] = rest.slice(1).split(';');
      headers.push({ TRKORR: trkorr, STRKORR: strkorr });
    } else if (rest.startsWith('K')) {
      const fields = rest.slice(1).split(';');
      const row = {};
      KEY_FIELDS.forEach((field, index) => {
        row[field] = index === KEY_FIELDS.length - 1 ? fields.slice(index).join(';') : fields[index];
      });
      keys.push(row);
    }
  }
  if (!ended) throw new Error('the helper class wrote no end mark: its output is incomplete');
  return answersOf(headers, keys);
}

const read = await bySql();
if (read !== undefined) return stored({ requests: read, route: 'sql' });
const className = helperName('RTK');
const answers = await inHelperClass(className, helperSource(className), 'Temporary: reads transport keys', readOutput);
return stored({ requests: answers, route: 'helper-class', class_name: className, deleted: true });

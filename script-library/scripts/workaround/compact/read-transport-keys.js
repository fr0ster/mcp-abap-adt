/**
 * @script read-transport-keys
 * @description Reads the table keys (E071K) of transport requests and tasks, which ADT
 * does not serve; returns { summary, data }, the requests the data.
 * @input {
 *   "type": "object",
 *   "description": "Reads the table keys of transport requests (E071K: which entries of a table, a view or a customizing object a request carries), which ADT does not serve — the transport tools name such an entry, never its keys. A request is read with its tasks. With the SQL read served it reads the request tables (E070, E071K) and creates nothing; else the same SELECT runs inside a temporary helper class, only where the server allows temporary objects (--allow-workaround; else it says so and creates nothing): created in the package and under the name the server gives, run and deleted at the end, also when a step failed. The helper class implements if_oo_adt_classrun, is named with the server's prefix, RTK_ and 8 hex digits, runs as the user, and its result comes from its console output; an error says whether it was deleted, and names it where it is still there.",
 *   "properties": {
 *     "requests": {"type": "array", "items": {"type": "string"}, "description": "The transport requests or tasks."}
 *   },
 *   "required": ["requests"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "JSON { summary: { unread?, incomplete?, routes, class_name?, deleted?, delete_failed?, requests }, data: [{ request, keys: [{ task?, pgmid, object, name, master_type, master_name, view?, function?, language?, key }], incomplete? } or { request, missing }] }: each request as asked, with the keys of itself and its tasks (task names the task a key sits in; key is the table key, * a generic one); missing says it is not in the system; incomplete says that not all of its keys may be there, or that the request itself was not among the rows served; routes is sql or temporary-class, and class_name the helper class, deleted true when it was deleted, else false with delete_failed, why: the class is still there under that name; incomplete is there only when an SQL read served fewer rows than SAP counts, a line for each such read, and the result is then not all there is. requests in the summary is the number of entries in data; unread names, first, each entry that was not read or not whole, with why.",
 *   "properties": {
 *     "summary": {
 *       "type": "object",
 *       "properties": {
 *         "unread": {"type": "array"},
 *         "routes": {"type": "array", "items": {"enum": ["sql", "temporary-class"]}},
 *         "class_name": {"type": "string"},
 *         "deleted": {"type": "boolean"},
 *         "delete_failed": {"type": "string"},
 *         "incomplete": {"type": "array"},
 *         "requests": {"type": "integer"}
 *       },
 *       "required": ["routes", "requests"]
 *     },
 *     "data": {"type": "array"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads the table keys (E071K) that transports and their tasks carry for tables, views and customizing objects.
 * @calls [HandlerWrite]
 * @calls [HandlerRun]
 * @calls [HandlerGetData]
 * @route sql: tool HandlerGetData
 * @route temporary-class: temporary-class
 * @kind onprem
 * @tables E070, E071K
 * @set compact
 * @group workaround
 */

// ---- the answer ------------------------------------------------------------

/** The script, as its refusals name it. */
const SCRIPT = 'read-transport-keys';

/**
 * The answer (the library README, "What a script answers"): `data`, each request with its table keys;
 * and `summary`: what was not read first —
 * `unread` names each entry not read, or not whole, with why —,
 * then the run's facts and the number of requests. The run places it by its size.
 */
function answerOf({ requests: data, incomplete, ...facts }) {
  const unread = data.flatMap((request) => {
    const why = request.missing ?? request.incomplete ?? request.unread;
    return why === undefined ? [] : [{ what: request.request, why }];
  });
  return {
    summary: {
      ...(unread.length === 0 ? {} : { unread }),
      ...(incomplete === undefined ? {} : { incomplete }),
      ...facts,
      requests: data.length,
    },
    data,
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

/**
 * The requests as answered, from the request rows (E070) and the key rows
 * (E071K with their request's parent), each as `sqlRows` answers them. A
 * request is missing only where neither its row nor a key of it came and the
 * requests were read whole; keys without its row are answered as they came.
 */
function answersOf(headers, keys) {
  const known = new Set(headers.rows.map((row) => cell(row, 'TRKORR')));
  return requests.map((request) => {
    const mine = keys.rows
      .filter((row) => cell(row, 'TRKORR') === request || cell(row, 'STRKORR') === request)
      .sort((first, second) => {
        const owner = cell(first, 'TRKORR').localeCompare(cell(second, 'TRKORR'));
        return owner !== 0 ? owner : Number(cell(first, 'AS4POS')) - Number(cell(second, 'AS4POS'));
      });
    const found = known.has(request);
    if (!found && mine.length === 0 && headers.incomplete === undefined) return { request, missing: 'no such request or task' };
    const unread = [
      ...(found ? [] : [`the request itself was not among the rows read${headers.incomplete === undefined ? '' : `; ${headers.incomplete}`}`]),
      ...(keys.incomplete === undefined ? [] : [keys.incomplete]),
    ];
    return {
      request,
      keys: mine.map((row) =>
        keyOf(request, cell(row, 'TRKORR'), cell(row, 'PGMID'), cell(row, 'OBJECT'), cell(row, 'OBJNAME'), cell(row, 'MASTERTYPE'), cell(row, 'MASTERNAME'), cell(row, 'VIEWNAME'), cell(row, 'OBJFUNC'), cell(row, 'LANG'), cell(row, 'TABKEY')),
      ),
      ...(unread.length === 0 ? {} : { incomplete: unread.join('; ') }),
    };
  });
}

/** `text` as a literal of ABAP and of its SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** The requests' list as SQL writes it, in pieces of a line each. */
function listParts() {
  return requests.map((number, at) => `${literal(number)}${at === requests.length - 1 ? '' : ','}`);
}

const HEADERS = 'SELECT trkorr, strkorr FROM e070';
const KEYS =
  'SELECT k~trkorr, h~strkorr, k~as4pos, k~pgmid, k~object, k~objname, k~mastertype, k~mastername, k~viewname, k~objfunc, k~lang, k~tabkey FROM e071k AS k INNER JOIN e070 AS h ON h~trkorr = k~trkorr';

/** The keys by SQL: undefined where the server reads no SQL, or refused the requests and no key came. A refused read of the requests loses no key that came: it is a short one, its words said. */
async function bySql() {
  const list = listParts().join(' ');
  const [found, keys] = await Promise.all([
    sqlRows(`${HEADERS} WHERE trkorr IN ( ${list} )`, requests.length, 0, 'the requests (E070)'),
    sqlRows(`${KEYS} WHERE k~trkorr IN ( ${list} ) OR h~strkorr IN ( ${list} )`, requests.length * 20, 1 % parallel, 'the keys (E071K)'),
  ]);
  if (keys.refused !== undefined || (found.refused !== undefined && keys.rows.length === 0)) return undefined;
  const headers = found.refused === undefined ? found : { rows: [], incomplete: found.refused };
  const incomplete = [headers.incomplete, keys.incomplete].filter((each) => each !== undefined);
  return { requests: answersOf(headers, keys), routes: ['sql'], ...(incomplete.length === 0 ? {} : { incomplete }) };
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
  return answersOf({ rows: headers }, { rows: keys });
}

const read = await bySql();
if (read !== undefined) return answerOf(read);
if (!temporary.allowed) throw lacking('the table keys (E071K)', ['the SQL read (HandlerGetData: start the server with --enable-data-tools)', HELPER_WAY]);
const className = helperName('RTK');
const { result: answers, helper } = await inHelperClass(className, helperSource(className), 'Temporary: reads transport keys', readOutput);
return answerOf({ requests: answers, routes: ['temporary-class'], ...helper });

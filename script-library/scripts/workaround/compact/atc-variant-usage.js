/**
 * @script atc-variant-usage
 * @description Reads where a check variant is used: the ATC configurations and run series that
 * name it, how many ATC results were made with it, by whom and when last, its worklists, the
 * Code Inspector inspections that use it, and the variants it stands for.
 * @input {
 *   "type": "object",
 *   "description": "Reads who uses a check variant, before it is changed or deleted. ADT serves none of it, so it is read from SAP's tables by the SQL read alone, only the rows of this variant. A use outside these tables (a tool that names the variant on each run) shows only in the results it made.",
 *   "properties": {
 *     "variant": {"type": "string", "description": "The check variant's name."}
 *   },
 *   "required": ["variant"]
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: unread first, only where a table was not read — each { what, why, how? }; routes (sql), variant, configurations (the names of the ATC configurations that run it by default), run_series and inspections (their counts), results { count, users, latest? } (users: how many users made them), worklists { count, latest? }, and stands_for, the variant names it is the replacement of. data: results_by, each { user, count, latest }, the most results first; run_series, each { name, title, changed_by, changed_at }; and inspections, each { name, version, user, executed }.",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads where a check variant is used: ATC configurations, run series and inspections that name it, and its latest results.
 * @calls HandlerGetData
 * @tables SATC_AC_RESULTH, SATC_CI_CF, SATC_CI_CFG_SRIE, SATC_WL_HEAD, SCICHKV_ALTER, SCICHKV_HD, SCIINS_INF
 * @kind onprem
 * @route sql: tool HandlerGetData
 * @set compact
 * @group workaround
 */

/** The calls of this script, each the tool and its arguments. */
const TOOLS = {
  sql: (statement, rows) => ['HandlerGetData', { sql_query: statement, max_rows: rows, detail: 'medium' }],
};

/** An answer's text. */
function textOf(answer) {
  return answer.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

/** An answer's JSON; undefined where its text is none. */
function jsonOf(answer) {
  const text = textOf(answer);
  return text.startsWith('{') ? JSON.parse(text) : undefined;
}

/** A tool's answer as data. Throws its words on an error. */
async function call([tool, input], key) {
  const answer = await mcp.call(tool, input, { session: key ?? 0 });
  if (answer.isError) throw new Error(`${tool}: ${jsonOf(answer)?.message ?? textOf(answer)}`);
  return jsonOf(answer) ?? {};
}

/** The largest row count SAP's SQL read accepts. */
const MOST_ROWS = 2147483646;

/** The first count of rows asked for; where SAP counts more, all of them are read. */
const FIRST_ROWS = 200;

/** `text` as a literal of ABAP SQL: in quotes, a quote in it doubled. */
const literal = (text) => `'${String(text).split("'").join("''")}'`;

/** A field of an SQL row, as text without its trailing blanks. */
function cell(row, name) {
  return String(row?.[name] ?? '').trimEnd();
}

/** A time stamp of SAP (UTC, its fraction left out) as a date and a time; '' where it is none. */
function timeOf(stamp) {
  const digits = String(stamp ?? '').split('.')[0].trim();
  if (digits.length !== 14) return '';
  const part = (from, to) => digits.slice(from, to);
  return `${part(0, 4)}-${part(4, 6)}-${part(6, 8)} ${part(8, 10)}:${part(10, 12)}:${part(12, 14)} UTC`;
}

/** How the SQL read is opened. */
const SQL_HOW = 'start the server with --enable-data-tools (and, where restrictions.allowed-tables is set, allow the ATC tables)';

/** What was not read, or not whole: each { what, why, how? }. */
const unread = [];

/** The routes this run took, each once, in the order taken. */
const routes = [];
function took(route) {
  if (!routes.includes(route)) routes.push(route);
}

/** The rows of `statement`; undefined where the read was refused. What was refused or came short is named in `unread`. */
async function sqlRows(statement, what, key, counting = false) {
  let rows = FIRST_ROWS;
  for (;;) {
    let table;
    try {
      table = await call(TOOLS.sql(statement, rows), key);
    } catch (error) {
      unread.push({ what, why: String(error?.message ?? error), how: SQL_HOW });
      return undefined;
    }
    took('sql');
    const listed = table.rows ?? [];
    const counted = table.total_rows ?? listed.length;
    // Of a statement that counts, SAP's own count is of the rows counted: its one row is the whole answer.
    if (counting || counted <= listed.length) return listed;
    if (rows >= Math.min(counted, MOST_ROWS)) {
      unread.push({ what, why: `${listed.length} of the ${counted} rows SAP counts were read` });
      return listed;
    }
    rows = Math.min(counted, MOST_ROWS);
  }
}

const variant = String(args.variant ?? '').trim().toUpperCase();
if (variant === '') throw new Error('variant is required');
const name = literal(variant);
const parallel = mcp.parallelCalls;

/** What names a variant, each a read of its own. */
const READS = [
  { of: 'configurations', what: 'the ATC configurations (SATC_CI_CF)', sql: `SELECT conf_name FROM satc_ci_cf WHERE checkvariant = ${name}` },
  { of: 'series', what: 'the run series (SATC_CI_CFG_SRIE)', sql: `SELECT name, title, changed_by, changed_on FROM satc_ci_cfg_srie WHERE check_variant = ${name} ORDER BY name` },
  { of: 'results', what: 'the ATC results (SATC_AC_RESULTH)', sql: `SELECT scheduled_by, COUNT(*) AS made, MAX( scheduled_on_ts ) AS latest FROM satc_ac_resulth WHERE chk_profile_name = ${name} GROUP BY scheduled_by ORDER BY scheduled_by` },
  { of: 'worklists', counting: true, what: 'the ATC worklists (SATC_WL_HEAD)', sql: `SELECT COUNT(*) AS made, MAX( changed_on ) AS latest FROM satc_wl_head WHERE chk_profile_name = ${name}` },
  {
    of: 'inspections',
    what: 'the Code Inspector inspections (SCIINS_INF)',
    sql: `SELECT i~inspecname, i~inspecvers, i~ciuser, i~execdate FROM sciins_inf AS i INNER JOIN scichkv_hd AS h ON h~checkvid = i~checkvid AND h~ciuser = i~checkuser WHERE h~checkvname = ${name}`,
  },
  { of: 'replaced', what: 'the variants it stands for (SCICHKV_ALTER)', sql: `SELECT checkvname_def FROM scichkv_alter WHERE checkvname_new = ${name}` },
];
const read = Object.fromEntries(await Promise.all(READS.map(async (each, at) => [each.of, await sqlRows(each.sql, each.what, at % parallel, each.counting)])));
if (routes.length === 0) throw new Error(`where ${variant} is used is read by the SQL read alone, and it was refused: ${unread[0].why}; ${SQL_HOW}`);

/** The count and the latest time a counting read answered. */
function madeOf([row]) {
  const latest = timeOf(row?.LATEST);
  return { count: Number(cell(row, 'MADE')), ...(latest === '' ? {} : { latest }) };
}

/** Who made the results: each user with the count and the latest, the most first. */
const resultsBy = (read.results ?? [])
  .map((row) => ({ user: cell(row, 'SCHEDULED_BY'), ...madeOf([row]) }))
  .sort((one, other) => other.count - one.count);

/** The results of every user together: how many, by how many users, the latest. */
function allResults() {
  const latest = resultsBy.map((each) => each.latest ?? '').sort().at(-1) ?? '';
  return { count: resultsBy.reduce((sum, each) => sum + each.count, 0), users: resultsBy.length, ...(latest === '' ? {} : { latest }) };
}

/** A date of SAP as a date; '' where it is none. */
function dateOf(text) {
  return text.length === 8 && Number(text) > 0 ? `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}` : '';
}

return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    routes,
    variant,
    ...(read.configurations === undefined ? {} : { configurations: read.configurations.map((row) => cell(row, 'CONF_NAME')) }),
    ...(read.series === undefined ? {} : { run_series: read.series.length }),
    ...(read.results === undefined ? {} : { results: allResults() }),
    ...(read.worklists === undefined ? {} : { worklists: madeOf(read.worklists) }),
    ...(read.inspections === undefined ? {} : { inspections: read.inspections.length }),
    ...(read.replaced === undefined ? {} : { stands_for: read.replaced.map((row) => cell(row, 'CHECKVNAME_DEF')).filter((each) => each !== variant) }),
  },
  data: {
    ...(read.results === undefined ? {} : { results_by: resultsBy }),
    ...(read.series === undefined
      ? {}
      : { run_series: read.series.map((row) => ({ name: cell(row, 'NAME'), title: cell(row, 'TITLE'), changed_by: cell(row, 'CHANGED_BY'), changed_at: timeOf(row.CHANGED_ON) })) }),
    ...(read.inspections === undefined
      ? {}
      : {
          inspections: read.inspections.map((row) => ({
            name: cell(row, 'INSPECNAME'),
            version: cell(row, 'INSPECVERS'),
            user: cell(row, 'CIUSER'),
            executed: dateOf(cell(row, 'EXECDATE')),
          })),
        }),
  },
};

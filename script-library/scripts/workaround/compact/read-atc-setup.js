/**
 * @script read-atc-setup
 * @description Reads how ATC is set up on the system: the check variant a run uses by default
 * and its checks, which transports are checked at release and which findings block it, what
 * pseudo comments do, the priorities changed from their defaults and the exemption policy. It
 * changes no setting.
 * @input {
 *   "type": "object",
 *   "description": "Reads the system-wide ATC setup and changes none of it. ADT gives the default check variant, its checks and what an exemption may name; the rest ADT serves nowhere, so it is read from SAP's tables by the SQL read: the configuration, each setting with SAP's own words for its value, the priorities that differ from their defaults and the exemption policy. Without the SQL read the answer opens with what stays unread.",
 *   "properties": {}
 * }
 * @output {
 *   "type": "object",
 *   "description": "{ summary, data }. summary: unread first, only where something was not read — each { what, why, how? }; routes (adt, sql: those that gave something), system_variant, configurations, each { name, check_variant, checked_at_release (which transports ATC checks at release, in words: only for those do blocks_release and informs_at_release count), release_check_flags { check_tasks, check_requests, check_tocs }, blocks_release, informs_at_release, release_check, pseudo_comments, changed_at, changed_by }, the settings as { value, means } with SAP's words; counts { checks, changed_priorities, exemption_policy }. data: checks (the names, named_by says by what), exemption_reasons and exemption_validities, changed_priorities, each { class, code, message, default_priority, priority, changed_by }, and exemption_policy, SAP's rows.",
 *   "properties": {
 *     "summary": {"type": "object"},
 *     "data": {"type": "object"}
 *   },
 *   "required": ["summary", "data"]
 * }
 * @purpose Reads the system-wide ATC setup: the default check variant, what is checked and blocked at transport release, changed priorities and the exemption policy.
 * @calls HandlerTest atc_customizing
 * @calls HandlerRead CHECK_VARIANT
 * @calls [HandlerGetData]
 * @tables DD04L, DD07T, SATC_CI_CF, SATC_CI_CF_P_E, SATC_CI_CHECK_POLICY
 * @kind onprem
 * @route adt: tool HandlerTest, tool HandlerRead; when the default check variant, its checks and what an exemption may name
 * @route sql: tool HandlerGetData; when the configuration, the changed priorities and the exemption policy
 * @set compact
 * @group workaround
 */

/** The calls of this script, each the tool and its arguments. */
const TOOLS = {
  customizing: () => ['HandlerTest', { action: 'atc_customizing' }],
  variant: (name) => ['HandlerRead', { object_type: 'CHECK_VARIANT', object_name: name, part: 'metadata', detail: 'terse' }],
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
async function sqlRows(statement, what, key) {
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
    if (counted <= listed.length) return listed;
    if (rows >= Math.min(counted, MOST_ROWS)) {
      unread.push({ what, why: `${listed.length} of the ${counted} rows SAP counts were read` });
      return listed;
    }
    rows = Math.min(counted, MOST_ROWS);
  }
}

// ---- what ADT gives ---------------------------------------------------------

/** What `read` answers; undefined, named in `unread`, where it failed. */
async function byAdt(what, request) {
  try {
    const answer = await call(request);
    took('adt');
    return answer;
  } catch (error) {
    unread.push({ what, why: String(error?.message ?? error) });
    return undefined;
  }
}

const customizing = await byAdt('the default check variant, and what an exemption may name', TOOLS.customizing());
const systemVariant = customizing?.system_variant;
const variant = systemVariant === undefined ? undefined : await byAdt(`the checks of ${systemVariant}`, TOOLS.variant(systemVariant));

if (variant?.remote_variant !== undefined) {
  unread.push({ what: `the checks of ${systemVariant}`, why: `it stands for the check variant ${variant.remote_variant} of a remote check system, which keeps the checks` });
}

// ---- what only the tables give ------------------------------------------------

/** The settings of a configuration by their fields: how the answer names each, and the data element whose values say what it means. */
const SETTINGS = {
  BLOCK_FINDINGS: { name: 'blocks_release', element: 'SATC_CI_TRANSPORT_SETTING' },
  INFORM_FINDINGS: { name: 'informs_at_release', element: 'SATC_CI_TRANSPORT_SETTING' },
  TRANSPORT_CHECK_POLICY: { name: 'release_check', element: 'SATC_CI_TRANSPORT_CHECK_POLICY' },
  PSEUDO_COMMENT_POLICY: { name: 'pseudo_comments', element: 'SATC_D_AC_MODE_FND_XTD_IN_CODE' },
};
const elements = [...new Set(Object.values(SETTINGS).map((each) => each.element))];

const configurationRows = await sqlRows('SELECT * FROM satc_ci_cf', 'the ATC configuration (SATC_CI_CF)');
const wordRows =
  configurationRows === undefined || configurationRows.length === 0
    ? []
    : ((await sqlRows(
        `SELECT e~rollname, t~domvalue_l, t~ddtext FROM dd04l AS e INNER JOIN dd07t AS t ON t~domname = e~domname WHERE e~as4local = 'A' AND t~as4local = 'A' AND t~ddlanguage = @sy-langu AND e~rollname IN ( ${elements.map(literal).join(', ')} )`,
        "SAP's words for the settings' values (DD07T)",
      )) ?? []);
// The whole view holds a row per message of every check: only those changed are asked for.
const priorityRows =
  configurationRows === undefined
    ? undefined
    : await sqlRows(
        'SELECT p~test, p~message_id, p~msg_title, p~default_priority, p~priority, p~last_changed_by FROM satc_ci_cf_p_e AS p WHERE p~priority <> p~default_priority',
        'the changed priorities (SATC_CI_CF_P_E)',
      );
const policyRows = configurationRows === undefined ? undefined : await sqlRows('SELECT * FROM satc_ci_check_policy', 'the exemption policy (SATC_CI_CHECK_POLICY)');
if (configurationRows === undefined) {
  // The first read was refused: the others would be too.
  unread[unread.length - 1].what = 'the ATC configuration, the changed priorities and the exemption policy (SATC_CI_CF, SATC_CI_CF_P_E, SATC_CI_CHECK_POLICY)';
}

/** A setting's value with SAP's words for it. */
function settingOf(row, field) {
  const value = cell(row, field);
  const words = wordRows.find((each) => cell(each, 'ROLLNAME') === SETTINGS[field].element && cell(each, 'DOMVALUE_L') === value);
  return { value, ...(words === undefined ? {} : { means: cell(words, 'DDTEXT') }) };
}

/** The kinds of transport a policy names by a flag of its own. */
const TRANSPORTS = { CHECK_TASKS: 'tasks', CHECK_REQUESTS: 'requests', CHECK_TOCS: 'transports of copies' };

/**
 * What is checked at release, as SAP decides it (CL_SATC_AC_TRANSPORT_CHECK,
 * _SHOULD_CHECK_TRANSPORT): of a correction transport (attribute SAPCORR) its
 * tasks alone, whatever the settings; else, with the policy C, the kinds
 * whose flag is set, with G, what the Transport Organizer's global setting
 * says. Without a check no finding blocks or informs.
 */
function checkedAtRelease(row) {
  const policy = cell(row, 'TRANSPORT_CHECK_POLICY');
  const correction = 'of a correction transport (attribute SAPCORR) the tasks alone';
  if (policy === 'G') {
    const what = "what the Transport Organizer's global setting says";
    unread.push({
      what: `${what}: which transports are checked at release (${cell(row, 'CONF_NAME')})`,
      why: 'the policy G leaves it to that setting, which this script does not read',
      how: 'an administrator reads it in SAP GUI, in the global customizing of the Transport Organizer (transaction SE03)',
    });
    return `${what}, which is not read here; ${correction}`;
  }
  const kinds = policy === 'C' ? Object.keys(TRANSPORTS).filter((flag) => cell(row, flag) === 'X').map((flag) => TRANSPORTS[flag]) : [];
  if (kinds.length === 0) return 'nothing but the tasks of a correction transport (attribute SAPCORR): for any other transport blocks_release and informs_at_release have no effect';
  return `${kinds.join(', ')}; ${correction}`;
}

const configurations = configurationRows?.map((row) => ({
  name: cell(row, 'CONF_NAME'),
  check_variant: cell(row, 'CHECKVARIANT'),
  checked_at_release: checkedAtRelease(row),
  release_check_flags: Object.fromEntries(Object.keys(TRANSPORTS).map((flag) => [flag.toLowerCase(), cell(row, flag) === 'X'])),
  ...Object.fromEntries(Object.keys(SETTINGS).map((field) => [SETTINGS[field].name, settingOf(row, field)])),
  changed_at: timeOf(row.LAST_CHANGED_AT),
  changed_by: cell(row, 'LAST_CHANGED_BY'),
}));
const changedPriorities = priorityRows?.map((row) => ({
  class: cell(row, 'TEST'),
  code: cell(row, 'MESSAGE_ID'),
  message: cell(row, 'MSG_TITLE'),
  default_priority: cell(row, 'DEFAULT_PRIORITY'),
  priority: cell(row, 'PRIORITY'),
  changed_by: cell(row, 'LAST_CHANGED_BY'),
}));

return {
  summary: {
    ...(unread.length === 0 ? {} : { unread }),
    routes,
    ...(customizing === undefined ? {} : { system_variant: systemVariant ?? 'none is named' }),
    ...(configurations === undefined ? {} : { configurations }),
    counts: {
      ...(variant?.check_count === undefined ? {} : { checks: variant.check_count }),
      ...(changedPriorities === undefined ? {} : { changed_priorities: changedPriorities.length }),
      ...(policyRows === undefined ? {} : { exemption_policy: policyRows.length }),
    },
  },
  data: {
    ...(variant?.checks === undefined ? {} : { checks: variant.checks, named_by: variant.named_by ?? 'check' }),
    ...(customizing === undefined ? {} : { exemption_reasons: customizing.reasons, exemption_validities: customizing.validities }),
    ...(changedPriorities === undefined ? {} : { changed_priorities: changedPriorities }),
    ...(policyRows === undefined ? {} : { exemption_policy: policyRows }),
  },
};

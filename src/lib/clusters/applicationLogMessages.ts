/**
 * The application-log view of a cluster (`exportCluster.ts`): the messages
 * of one log, as `BALDAT` keeps them — one cluster per `BLOCK` of the log,
 * each exporting the tables of `BAL_S_MSGS` (include `SBALTYPE`, read on
 * premise 2026-12-24): `T_MHDR` (a header per message), `T_PAR1` and
 * `T_PAR2` (parameters), and one table per combination of the message's
 * segments, named `T_<variables><context><source><parameters>`:
 *
 * - variables: `1` four 20-character `MSGV1..4`, `2` four of 50;
 * - context: `0` none (two 1-character placeholders), `1` a table name of
 *   30 characters and a value of 64, `2` of 128, `3` of 256;
 * - source: `0` none (four 1-character placeholders), `1` the variables'
 *   sources (`BALMSGVSRC`);
 * - parameters: `0` none (four 1-character placeholders), `1` an
 *   alternative text and a callback (`BALTEXT`, `BAL_S_CLBK`);
 *
 * each row the message number (`BALMNR`), the variables, the context, the
 * source, the parameters, then `BAL_S_MESSAGE`: type, class, number, detail
 * level, problem class, sort criterion, time stamp and count.
 *
 * Read: the tables of variables `1` and `2`, any context, no source and no
 * parameters, each row's fields checked against that layout (measured:
 * `T_1000`, `T_1300`, `T_2000`, every message as
 * `BAPI_APPLICATIONLOG_GETDETAIL` gave it). A table of a source or
 * parameters segment holding rows, and parameter tables holding rows, were
 * not seen: they are refused, named, never guessed. Empty tables are not
 * read. Plain code, no regular expression.
 */
import {
  CLUSTER_REFUSAL_WORDS,
  type ClusterField,
  type ClusterObject,
  type ClusterRefusal,
  type ClusterRow,
  type Decoded,
  decodedCluster,
  type FieldType,
  rowValues,
} from './exportCluster';

/** One message of an application log. */
export interface LogMessage {
  /** `MSGNUMBER`: the message's number within its log. */
  readonly number: string;
  /** `MSGTY`: A, E, W, I or S. */
  readonly type: string;
  /** `MSGID`: the message class. */
  readonly messageClass: string;
  /** `MSGNO`: the message's number in its class. */
  readonly messageNumber: string;
  /** `MSGV1..4`, trailing blanks trimmed. */
  readonly variables: readonly [string, string, string, string];
  /** `DETLEVEL`: the level of detail. */
  readonly detailLevel: string;
  /** `PROBCLASS`: the problem class. */
  readonly problemClass: string;
  /** `ALSORT`: the sort criterion. */
  readonly sortCriterion: string;
  /** `TIME_STMP`: the UTC time stamp, as its packed digits. */
  readonly timeStamp: string;
  /** `MSG_COUNT`: how often the message was collected. */
  readonly count: number;
  /** The context, where the message carries one: its structure's name and its value. */
  readonly context?:
    | { readonly structure: string; readonly value: string }
    | undefined;
}

/** The refusals of the application-log view beside the cluster's. */
export type LogMessageRefusal =
  | ClusterRefusal
  | 'message-table-not-measured'
  | 'message-segment-not-measured'
  | 'message-layout-not-measured'
  | 'parameters-not-measured'
  | 'message-number-repeated';

/** The words of the view's own refusals. */
export const LOG_MESSAGE_REFUSAL_WORDS: Readonly<
  Record<Exclude<LogMessageRefusal, ClusterRefusal>, string>
> = {
  'message-table-not-measured':
    'the log holds a table that is not one of the message tables of BAL_S_MSGS',
  'message-segment-not-measured':
    'the log holds messages with variable sources or parameters (a T_xx1x or T_xxx1 table), which are not read yet (only empty ones were measured)',
  'message-layout-not-measured':
    "a message table's fields are not the layout measured for its name",
  'parameters-not-measured':
    'the log holds message parameters (T_PAR1 or T_PAR2), which are not read yet (only empty ones were measured)',
  'message-number-repeated': 'two messages of the log carry the same number',
};

/** The words of every refusal of the view, the cluster's included. */
export const LOG_REFUSAL_WORDS: Readonly<Record<LogMessageRefusal, string>> = {
  ...CLUSTER_REFUSAL_WORDS,
  ...LOG_MESSAGE_REFUSAL_WORDS,
};

/** One measured field: its type and its length in bytes (UTF-16LE), decimals for a packed one. */
interface Expected {
  readonly type: FieldType;
  readonly length: number;
  readonly decimals?: number;
}

const char = (characters: number): Expected => ({
  type: 'C',
  length: 2 * characters,
});

/** The variables' lengths, by the table name's first digit. */
const VARIABLES: ReadonlyMap<string, number> = new Map([
  ['1', 20],
  ['2', 50],
]);

/** The context value's length, by the second digit; `0` has none. */
const CONTEXT: ReadonlyMap<string, number> = new Map([
  ['1', 64],
  ['2', 128],
  ['3', 256],
]);

/**
 * The non-padding fields of a message table of `variables` and `context`
 * characters (no source, no parameters), in order.
 */
function layout(variables: number, context: number | undefined): Expected[] {
  return [
    { type: 'N', length: 12 },
    char(variables),
    char(variables),
    char(variables),
    char(variables),
    ...(context === undefined ? [char(1), char(1)] : [char(30), char(context)]),
    // No source: four placeholders; no parameters: four.
    char(1),
    char(1),
    char(1),
    char(1),
    char(1),
    char(1),
    char(1),
    char(1),
    // BAL_S_MESSAGE.
    char(1),
    char(20),
    { type: 'N', length: 6 },
    char(1),
    char(1),
    char(3),
    { type: 'P', length: 11, decimals: 7 },
    { type: 'I', length: 4 },
  ];
}

/** Whether `fields`, padding left out, are exactly `expected`. */
function matches(
  fields: readonly ClusterField[],
  expected: readonly Expected[],
): boolean {
  const values = fields.filter((field) => !field.padding);
  return (
    values.length === expected.length &&
    values.every((field, i) => {
      const want = expected[i];
      return (
        want !== undefined &&
        field.type === want.type &&
        field.length === want.length &&
        (want.decimals === undefined || field.decimals === want.decimals)
      );
    })
  );
}

/** What a table of the cluster is to this view. */
type TableRole =
  | { readonly role: 'header' }
  | { readonly role: 'parameters' }
  | {
      readonly role: 'messages';
      readonly variables: number;
      readonly context: number | undefined;
      readonly measured: boolean;
    }
  | { readonly role: 'unknown' };

/** The role of the table named `name`. */
function roleOf(name: string): TableRole {
  if (name === 'T_MHDR') return { role: 'header' };
  if (name === 'T_PAR1' || name === 'T_PAR2') return { role: 'parameters' };
  if (name.length !== 6 || !name.startsWith('T_')) return { role: 'unknown' };
  const [v, c, s, p] = name.slice(2);
  const variables = v === undefined ? undefined : VARIABLES.get(v);
  const binary = (digit: string | undefined) => digit === '0' || digit === '1';
  if (
    variables === undefined ||
    c === undefined ||
    (c !== '0' && !CONTEXT.has(c)) ||
    !binary(s) ||
    !binary(p)
  ) {
    return { role: 'unknown' };
  }
  return {
    role: 'messages',
    variables,
    context: CONTEXT.get(c),
    measured: s === '0' && p === '0',
  };
}

/** A refusal of the view about `object`. */
function refusedAbout<T>(
  reason: LogMessageRefusal,
  object: string,
): Decoded<T, LogMessageRefusal> {
  return { ok: false, reason, object };
}

/**
 * The messages of one table of a log's cluster, or why they are not read:
 * an empty table and `T_MHDR` hold none to read; a table that is not a
 * message table, parameters holding rows, a source or parameters segment
 * holding rows, and fields other than the layout measured for the name are
 * refused, named.
 */
export function messageTableMessages(
  table: ClusterObject,
  version: 5 | 6,
): Decoded<LogMessage[], LogMessageRefusal> {
  const role = roleOf(table.name);
  if (table.rows.length === 0 || role.role === 'header') {
    return { ok: true, value: [] };
  }
  if (role.role === 'unknown' || table.kind !== 'table') {
    return refusedAbout('message-table-not-measured', table.name);
  }
  if (role.role === 'parameters') {
    return refusedAbout('parameters-not-measured', table.name);
  }
  if (!role.measured) {
    return refusedAbout('message-segment-not-measured', table.name);
  }
  if (!matches(table.fields, layout(role.variables, role.context))) {
    return refusedAbout('message-layout-not-measured', table.name);
  }
  const messages: LogMessage[] = [];
  for (const row of table.rows) {
    const read = rowValues(table, row, version);
    if (!read.ok) return read;
    const text = (i: number) => String(read.value[i] ?? '');
    const structure = text(5);
    messages.push({
      number: text(0),
      variables: [text(1), text(2), text(3), text(4)],
      // Context present only where the table has one and the row names it.
      ...(role.context !== undefined && structure !== ''
        ? { context: { structure, value: text(6) } }
        : {}),
      type: text(15),
      messageClass: text(16),
      messageNumber: text(17),
      detailLevel: text(18),
      problemClass: text(19),
      sortCriterion: text(20),
      timeStamp: text(21),
      count: Number(read.value[22] ?? 0),
    });
  }
  return { ok: true, value: messages };
}

/**
 * The messages the `BALDAT` rows of one log hold — `blocks` its rows by
 * `BLOCK` —, each block decoded on its own, the messages in their numbers'
 * order; or why they are not read.
 */
export function applicationLogMessages(
  blocks: ReadonlyMap<string, readonly ClusterRow[]>,
): Decoded<readonly LogMessage[], LogMessageRefusal> {
  if (blocks.size === 0) return { ok: false, reason: 'no-rows' };
  const messages: LogMessage[] = [];
  for (const rows of blocks.values()) {
    const cluster = decodedCluster(rows);
    if (!cluster.ok) return cluster;
    for (const table of cluster.value.objects) {
      const read = messageTableMessages(table, cluster.value.version);
      if (!read.ok) return read;
      messages.push(...read.value);
    }
  }
  messages.sort((a, b) =>
    a.number < b.number ? -1 : a.number > b.number ? 1 : 0,
  );
  for (let i = 1; i < messages.length; i += 1) {
    if (messages[i]?.number === messages[i - 1]?.number) {
      return { ok: false, reason: 'message-number-repeated' };
    }
  }
  return { ok: true, value: messages };
}

/**
 * The text of a message whose short text (`T100-TEXT`) is `text`, its
 * placeholders filled as `MESSAGE … WITH` fills them: `&1`..`&4` the
 * variable of that number, a bare `&` the next variable in turn, `&&` one
 * `&`; a variable's trailing blanks dropped.
 */
export function messageText(
  text: string,
  variables: readonly string[],
): string {
  let out = '';
  let next = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char !== '&') {
      out += char;
      continue;
    }
    const following = text[i + 1];
    if (following === '&') {
      out += '&';
      i += 1;
    } else if (
      following !== undefined &&
      following >= '1' &&
      following <= '4'
    ) {
      out += blanksTrimmed(variables[Number(following) - 1] ?? '');
      i += 1;
    } else {
      out += blanksTrimmed(variables[next] ?? '');
      next += 1;
    }
  }
  // The text is a character field: its trailing blanks are not kept.
  return blanksTrimmed(out);
}

/** `text` without the blanks at its end (blanks only, as ABAP drops them). */
function blanksTrimmed(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 0x20) end -= 1;
  return text.slice(0, end);
}

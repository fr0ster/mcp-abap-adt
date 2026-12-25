/**
 * `GetApplicationLog`: application logs (SLG1) — each log's header and its
 * messages — read from the tables they are stored in, by this server's own
 * code: the headers from `BALHDR`, the messages from `BALDAT`, whose
 * clusters (`CLUSTD`, one per `BLOCK`) are decoded here
 * (`lib/clusters/applicationLogMessages.ts`), and, in a language asked for,
 * the messages' short texts from `T100`. No RFC module, no class: ADT
 * serves the log objects (`applicationlog/objects`, SLG0) but no read of a
 * log's messages, so the table route is the one an analysis tool takes
 * (spec, part 4).
 *
 * Every read goes through the free-style data preview (`getSqlQuery`). The
 * tool is no data tool: a log's messages are support data, read without
 * `--enable-data-tools` as long texts are (owner, 2026-12-24); its tables
 * (`BALHDR`, `BALDAT`, `T100`) are checked by the table lists, and it is
 * refused first where the system's discovery lists the data preview without
 * `datapreview/freestyle` (`toolNeeds.ts`).
 *
 * The messages are read in one statement: `BALDAT` joined with `BALHDR` on
 * the log handle, under the headers' own conditions. The preview may refuse
 * `ORDER BY` (it appends its own `INTO` after the statement, which some
 * releases refuse there), so the rows are sorted here. A pattern's
 * `*` is sent as `LIKE`'s `%` and the rows SAP answers are then held to the
 * pattern here. The selection is the caller's — at least one criterion —
 * and the row count asked of the preview is the largest SAP accepts. A log
 * whose clusters cannot be decoded is named unread with its number and the
 * reason, first in the answer.
 */
import * as z from 'zod';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer, answerFailure, answerPayload } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import {
  applicationLogMessages,
  LOG_REFUSAL_WORDS,
  type LogMessage,
  type LogMessageRefusal,
  messageText,
} from '../../../lib/clusters/applicationLogMessages';
import type { ClusterRow } from '../../../lib/clusters/exportCluster';
import { purpose, toolDescription } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import type { JsonValue } from '../../../lib/json';
import { analyseException } from '../../../lib/readings';
import { ourUtils } from '../../../lib/strategies/resultSets';
import type { SqlPreview } from '../../../lib/strategies/sqlPreview';
import { LARGEST_ROW_COUNT, matchesPattern } from './handleGetLongText';

/** Application logs' area of `BALDAT` (`RELID`). */
const LOG_AREA = 'AL';

/** The `BALHDR` columns read: the log's key and its header. */
const HEADER_COLUMNS = [
  'LOGNUMBER',
  'LOG_HANDLE',
  'OBJECT',
  'SUBOBJECT',
  'EXTNUMBER',
  'ALDATE',
  'ALTIME',
  'ALUSER',
  'ALTCODE',
  'ALPROG',
  'MSG_CNT_AL',
  'MSG_CNT_A',
  'MSG_CNT_E',
  'MSG_CNT_W',
  'MSG_CNT_I',
  'MSG_CNT_S',
] as const;

/** The `BALDAT` columns read: the log's handle and its cluster rows. */
const MESSAGE_COLUMNS = [
  'LOG_HANDLE',
  'BLOCK',
  'SRTF2',
  'CLUSTR',
  'CLUSTD',
] as const;

/** The selecting arguments, each with the `BALHDR` column it selects and whether `*` patterns apply. */
const CRITERIA = [
  { argument: 'log_number', column: 'LOGNUMBER', pattern: false },
  { argument: 'object', column: 'OBJECT', pattern: true },
  { argument: 'subobject', column: 'SUBOBJECT', pattern: true },
  { argument: 'external_id', column: 'EXTNUMBER', pattern: true },
  { argument: 'program', column: 'ALPROG', pattern: true },
  { argument: 'transaction', column: 'ALTCODE', pattern: true },
  { argument: 'user', column: 'ALUSER', pattern: true },
] as const;

type Criterion = (typeof CRITERIA)[number]['argument'];

/** Whether `value` is a date as `YYYYMMDD`: eight digits. */
function isDate(value: string): boolean {
  if (value.length !== 8) return false;
  for (const char of value) if (char < '0' || char > '9') return false;
  return true;
}

/** Whether `value` holds no control character (CR, LF, tab, …): a statement line is never split by a value. */
function printable(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

/** A selecting text: no control character. */
const textField = (words: string) =>
  z
    .string()
    .refine(printable, { message: `${words} holds no control character` })
    .optional();

const dateField = (words: string) =>
  z
    .string()
    .refine((value) => isDate(value.trim()), {
      message: `${words} is a date as YYYYMMDD`,
    })
    .optional();

const LANGUAGE_WORDS =
  "language is SAP's one-character key as T100 stores it (E, D, 1, …), not an ISO code such as EN";

const NO_CRITERION =
  'at least one of log_number, object, subobject, external_id, program, transaction, user, date_from or date_to is required';

export const TOOL_DEFINITION = {
  name: 'GetApplicationLog',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads application logs (SLG1) — each header and its messages, texts in a language asked for; an undecodable log comes first, with its number and reason.',
    ),
  }),
  inputSchema: z
    .object({
      log_number: textField('log_number').describe(
        'Log number (LOGNUMBER), 20 digits.',
      ),
      object: textField('object').describe(
        'Log object (SLG0), or a pattern with * for any characters.',
      ),
      subobject: textField('subobject').describe(
        'Subobject, or a pattern with *.',
      ),
      external_id: textField('external_id').describe(
        'External ID (EXTNUMBER), or a pattern with *.',
      ),
      program: textField('program').describe(
        'Program that wrote the log (ALPROG), or a pattern with *.',
      ),
      transaction: textField('transaction').describe(
        'Transaction code (ALTCODE), or a pattern with *.',
      ),
      user: textField('user').describe(
        'User who wrote the log (ALUSER), or a pattern with *.',
      ),
      date_from: dateField('date_from').describe(
        'Logs written on or after this date (ALDATE), YYYYMMDD.',
      ),
      date_to: dateField('date_to').describe(
        'Logs written on or before this date (ALDATE), YYYYMMDD.',
      ),
      language: z
        .string()
        .refine((value) => [...value.trim()].length === 1 && printable(value), {
          message: LANGUAGE_WORDS,
        })
        .optional()
        .describe(
          "SAP's one-character language key of the message texts (T100-SPRSL, CHAR 1), as stored: E, D, 1, …; not an ISO code such as EN. Not given: no texts, T100 not read.",
        ),
      messages: z
        .boolean()
        .optional()
        .describe(
          'Default true: each log with its messages. false: the headers alone, BALDAT not read.',
        ),
    })
    .superRefine((args, ctx) => {
      const given = (value: string | undefined) =>
        value !== undefined && value.trim() !== '';
      const any =
        CRITERIA.some(({ argument }) => given(args[argument])) ||
        given(args.date_from) ||
        given(args.date_to);
      if (!any) ctx.addIssue({ code: 'custom', message: NO_CRITERION });
    }),
} as const;

type GetApplicationLogArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/** The selection as sent: each criterion trimmed, upper-cased but the user's and the external ID's case kept. */
interface Selection {
  readonly criteria: ReadonlyMap<Criterion, string>;
  readonly dateFrom?: string | undefined;
  readonly dateTo?: string | undefined;
  readonly language?: string | undefined;
  readonly messages: boolean;
}

/** `value` as an ABAP SQL literal: quoted, a quote inside doubled. */
function literal(value: string): string {
  let quoted = "'";
  for (const char of value) quoted += char === "'" ? "''" : char;
  return `${quoted}'`;
}

/** `pattern` as a `LIKE` pattern: each `*` a `%`. */
function likePattern(pattern: string): string {
  let like = '';
  for (const char of pattern) like += char === '*' ? '%' : char;
  return like;
}

/** The conditions of the selection on `BALHDR`, each column under `prefix`. */
function conditions(selection: Selection, prefix: string): string[] {
  const lines: string[] = [];
  for (const { argument, column, pattern } of CRITERIA) {
    const value = selection.criteria.get(argument);
    if (value === undefined) continue;
    lines.push(
      pattern && value.includes('*')
        ? `${prefix}${column} LIKE ${literal(likePattern(value))}`
        : `${prefix}${column} = ${literal(value)}`,
    );
  }
  if (selection.dateFrom !== undefined) {
    lines.push(`${prefix}ALDATE >= ${literal(selection.dateFrom)}`);
  }
  if (selection.dateTo !== undefined) {
    lines.push(`${prefix}ALDATE <= ${literal(selection.dateTo)}`);
  }
  return lines;
}

/** The `BALHDR` read of the selection. */
export function headerQuery(selection: Selection): string {
  return [
    `SELECT ${HEADER_COLUMNS.join(', ')}`,
    'FROM BALHDR',
    `WHERE ${conditions(selection, '').join('\nAND ')}`,
  ].join('\n');
}

/** The `BALDAT` read of the selection: joined with `BALHDR` on the handle, under the same conditions. */
export function messagesQuery(selection: Selection): string {
  return [
    `SELECT ${MESSAGE_COLUMNS.map((column) => `BALDAT~${column}`).join(', ')}`,
    'FROM BALDAT INNER JOIN BALHDR ON BALHDR~LOG_HANDLE = BALDAT~LOG_HANDLE',
    `WHERE BALDAT~RELID = ${literal(LOG_AREA)}`,
    `AND ${conditions(selection, 'BALHDR~').join('\nAND ')}`,
  ].join('\n');
}

/** The `T100` read of the short texts of `keys` (class → numbers) in `language`. */
export function textsQuery(
  language: string,
  keys: ReadonlyMap<string, ReadonlySet<string>>,
): string {
  const classes = [...keys].map(
    ([messageClass, numbers]) =>
      `( ARBGB = ${literal(messageClass)} AND MSGNR IN (${[...numbers]
        .map(literal)
        .join(', ')}) )`,
  );
  return [
    'SELECT ARBGB, MSGNR, TEXT',
    'FROM T100',
    `WHERE SPRSL = ${literal(language)}`,
    `AND ( ${classes.join('\nOR ')} )`,
  ].join('\n');
}

type PreviewRow = Readonly<Record<string, string | null>>;

/** A cell of a preview row: its text without trailing blanks, a blank cell empty. */
function cell(row: PreviewRow, column: string): string {
  return (row[column] ?? '').trimEnd();
}

/** A count cell as a number: digits only; anything else answered as its text. */
function count(row: PreviewRow, column: string): number | string {
  const text = cell(row, column).trim();
  if (text === '') return 0;
  for (const char of text) if (char < '0' || char > '9') return text;
  return Number(text);
}

/** Whether the header `row` matches every pattern of the selection. */
function selected(selection: Selection, row: PreviewRow): boolean {
  return CRITERIA.every(({ argument, column, pattern }) => {
    const value = selection.criteria.get(argument);
    return (
      value === undefined ||
      !pattern ||
      matchesPattern(cell(row, column), value)
    );
  });
}

/** A message as answered. */
export interface AnsweredMessage {
  readonly number: string;
  readonly type: string;
  readonly id: string;
  readonly msgno: string;
  readonly text?: string | undefined;
  readonly variables: readonly string[];
  readonly level: string;
  readonly problem_class: string;
  readonly sort: string;
  readonly time_stamp: string;
  readonly count: number;
  readonly context?:
    | { readonly structure: string; readonly value: string }
    | undefined;
}

/** A log read: its number, its header and, when asked, its messages. */
export interface ApplicationLog {
  readonly log_number: string;
  readonly object: string;
  readonly subobject: string;
  readonly external_id: string;
  readonly date: string;
  readonly time: string;
  readonly user: string;
  readonly program: string;
  readonly transaction: string;
  readonly counts: {
    readonly all: number | string;
    readonly abort: number | string;
    readonly error: number | string;
    readonly warning: number | string;
    readonly info: number | string;
    readonly success: number | string;
  };
  readonly messages?: readonly AnsweredMessage[] | undefined;
}

/** Why a log's messages are not answered: the decoder's reasons and the header's. */
export type UnreadReason = LogMessageRefusal | HeaderRefusal;

/** The refusals the header decides: its count against what is stored. */
type HeaderRefusal = 'messages-not-stored';

const HEADER_REFUSAL_WORDS: Readonly<Record<HeaderRefusal, string>> = {
  'messages-not-stored':
    'the header counts messages, but BALDAT holds no rows for this log: they were not stored or are no longer (the tables do not say which)',
};

const COUNT_DIFFERS_WORDS =
  'the messages read are not as many as the header counts (MSG_CNT_AL): a block of the log is missing, or one more is stored; the messages read are answered';

function wordsOf(reason: UnreadReason): string {
  return reason === 'messages-not-stored'
    ? HEADER_REFUSAL_WORDS[reason]
    : LOG_REFUSAL_WORDS[reason];
}

/** A log not read: its number, the reason, its words and the table it is about. */
export interface UnreadLog {
  readonly log_number: string;
  readonly reason: UnreadReason;
  readonly words: string;
  readonly table?: string | undefined;
}

/** A log answered with fewer or more messages than its header counts: both numbers. */
export interface CountDiffers {
  readonly log_number: string;
  readonly words: string;
  readonly header: number;
  readonly read: number;
}

/** A read that failed after the headers: its table, what the answer lacks for it, and SAP's answer as a failure reads it. */
export interface FailedRead {
  readonly table: 'BALDAT' | 'T100';
  readonly words: string;
  readonly error: JsonValue;
}

/** What a failed read leaves out of the answer. */
const FAILED_WORDS: Readonly<Record<FailedRead['table'], string>> = {
  BALDAT:
    "the BALDAT read failed: the logs' headers are answered, their messages are not",
  T100: 'the T100 read failed: the messages are answered without texts',
};

/** The answer: what is not read first, then the logs. */
export interface ApplicationLogAnswer {
  readonly unread?: readonly UnreadLog[] | undefined;
  readonly failed?: readonly FailedRead[] | undefined;
  readonly count_differs?: readonly CountDiffers[] | undefined;
  /** When SAP answered fewer rows than a selection holds: which read, of how many. */
  readonly incomplete?: string | undefined;
  readonly logs: readonly ApplicationLog[];
}

/** What cut a read: its table and how many rows came of how many, when SAP reports fewer than it holds. */
function cutOf(table: string, preview: SqlPreview): string | undefined {
  return preview.total_rows !== undefined &&
    preview.rows.length < preview.total_rows
    ? `${table} ${preview.rows.length} of ${preview.total_rows} rows`
    : undefined;
}

/** The headers the selection holds, in their numbers' order. */
function selectedHeaders(selection: Selection, headers: SqlPreview) {
  return headers.rows
    .filter((row) => selected(selection, row))
    .sort((a, b) => {
      const x = cell(a, 'LOGNUMBER');
      const y = cell(b, 'LOGNUMBER');
      return x < y ? -1 : x > y ? 1 : 0;
    });
}

/** Each log handle's `BALDAT` rows, by block. */
function rowsByHandle(
  rows: SqlPreview,
): Map<string, Map<string, ClusterRow[]>> {
  const byHandle = new Map<string, Map<string, ClusterRow[]>>();
  for (const row of rows.rows) {
    const handle = cell(row, 'LOG_HANDLE');
    const blocks = byHandle.get(handle) ?? new Map<string, ClusterRow[]>();
    const block = cell(row, 'BLOCK');
    const list = blocks.get(block) ?? [];
    list.push({
      srtf2: cell(row, 'SRTF2'),
      clustr: cell(row, 'CLUSTR'),
      clustd: cell(row, 'CLUSTD'),
    });
    blocks.set(block, list);
    byHandle.set(handle, blocks);
  }
  return byHandle;
}

/** A log's decoded messages, or why they are not answered. */
type DecodedLog =
  | {
      readonly ok: true;
      readonly messages: readonly LogMessage[];
      /** The header's count, where the messages read are not as many. */
      readonly header?: number | undefined;
    }
  | {
      readonly ok: false;
      readonly reason: UnreadReason;
      readonly table?: string | undefined;
    };

/** The messages of every selected log, by log number. */
type Decoded = ReadonlyMap<string, DecodedLog>;

/**
 * One log's messages from its blocks, held to its header's count
 * (`MSG_CNT_AL`; measured 2026-12-24 equal to the messages stored, for logs
 * of 3 and 405 messages): no rows where the header counts none is a log
 * without messages; no rows where it counts some is named with its reason; a
 * count that differs keeps the messages read and carries the header's.
 */
function decodedLog(
  header: PreviewRow,
  blocks: ReadonlyMap<string, readonly ClusterRow[]> | undefined,
): DecodedLog {
  const counted = count(header, 'MSG_CNT_AL');
  if (blocks === undefined) {
    return counted === 0
      ? { ok: true, messages: [] }
      : { ok: false, reason: 'messages-not-stored' };
  }
  const read = applicationLogMessages(blocks);
  if (!read.ok) {
    return {
      ok: false,
      reason: read.reason,
      ...(read.object === undefined ? {} : { table: read.object }),
    };
  }
  return typeof counted === 'number' && counted !== read.value.length
    ? { ok: true, messages: read.value, header: counted }
    : { ok: true, messages: read.value };
}

/** The messages of every selected log, decoded once. */
function decodedLogs(
  headers: readonly PreviewRow[],
  rows: SqlPreview,
): Decoded {
  const byHandle = rowsByHandle(rows);
  const decoded = new Map<string, DecodedLog>();
  for (const header of headers) {
    decoded.set(
      cell(header, 'LOGNUMBER'),
      decodedLog(header, byHandle.get(cell(header, 'LOG_HANDLE'))),
    );
  }
  return decoded;
}

/** The message classes and numbers the decoded logs name. */
export function messageKeys(
  decoded: Decoded,
): Map<string, ReadonlySet<string>> {
  const keys = new Map<string, Set<string>>();
  for (const log of decoded.values()) {
    if (!log.ok) continue;
    for (const message of log.messages) {
      if (message.messageClass === '') continue;
      const numbers = keys.get(message.messageClass) ?? new Set<string>();
      numbers.add(message.messageNumber);
      keys.set(message.messageClass, numbers);
    }
  }
  return keys;
}

const textKey = (messageClass: string, number: string) =>
  `${messageClass}\u0000${number}`;

/** The short text of each class and number `T100` answered. */
function textsOf(texts: SqlPreview): Map<string, string> {
  const byKey = new Map<string, string>();
  for (const row of texts.rows) {
    byKey.set(
      textKey(cell(row, 'ARBGB'), cell(row, 'MSGNR')),
      cell(row, 'TEXT'),
    );
  }
  return byKey;
}

/**
 * A message's text: its `T100` short text filled with its variables; with
 * none in the language asked, what `MESSAGE` shows for a message `T100` does
 * not hold — type, class and number in upper case, joined by colons (ABAP
 * keyword documentation, `MESSAGE` msg; not measured: the BAPI's `MESSAGE`
 * was empty for a language without texts, 2026-12-24). No text where no
 * texts were read, or the message names no class.
 */
function textOf(
  message: LogMessage,
  texts: ReadonlyMap<string, string> | undefined,
): string | undefined {
  if (texts === undefined || message.messageClass === '') return undefined;
  const short = texts.get(textKey(message.messageClass, message.messageNumber));
  return short === undefined
    ? [message.type, message.messageClass, message.messageNumber]
        .join(':')
        .toUpperCase()
    : messageText(short, message.variables);
}

function answered(
  message: LogMessage,
  texts: ReadonlyMap<string, string> | undefined,
): AnsweredMessage {
  const text = textOf(message, texts);
  return {
    number: message.number,
    type: message.type,
    id: message.messageClass,
    msgno: message.messageNumber,
    ...(text === undefined ? {} : { text }),
    variables: message.variables,
    level: message.detailLevel,
    problem_class: message.problemClass,
    sort: message.sortCriterion,
    time_stamp: message.timeStamp,
    count: message.count,
    ...(message.context === undefined ? {} : { context: message.context }),
  };
}

/** What was read: the headers always, then what the chain got to. */
export interface ApplicationLogReads {
  readonly headers: SqlPreview;
  /** The `BALDAT` rows and their decoding, when read. */
  readonly rows?:
    | { readonly preview: SqlPreview; readonly decoded: Decoded }
    | undefined;
  /** The `T100` rows, when read. */
  readonly texts?: SqlPreview | undefined;
  /** The reads that failed after the headers. */
  readonly failed?: readonly FailedRead[] | undefined;
}

/**
 * The answer from what was read: the headers held to the patterns, each
 * log's decoded messages; a log not read and a read that failed named first,
 * with their reasons.
 */
export function applicationLogAnswer(
  selection: Selection,
  reads: ApplicationLogReads,
): ApplicationLogAnswer {
  const chosen = selectedHeaders(selection, reads.headers);
  const decoded: Decoded = reads.rows?.decoded ?? new Map<never, never>();
  const byKey = reads.texts === undefined ? undefined : textsOf(reads.texts);
  const baldatFailed = (reads.failed ?? []).some((f) => f.table === 'BALDAT');
  const logs: ApplicationLog[] = [];
  const unread: UnreadLog[] = [];
  const differs: CountDiffers[] = [];
  for (const header of chosen) {
    const number = cell(header, 'LOGNUMBER');
    const read = decoded.get(number);
    if (read !== undefined && !read.ok) {
      unread.push({
        log_number: number,
        reason: read.reason,
        words: wordsOf(read.reason),
        ...(read.table === undefined ? {} : { table: read.table }),
      });
      continue;
    }
    if (read?.header !== undefined) {
      differs.push({
        log_number: number,
        words: COUNT_DIFFERS_WORDS,
        header: read.header,
        read: read.messages.length,
      });
    }
    logs.push({
      log_number: number,
      object: cell(header, 'OBJECT'),
      subobject: cell(header, 'SUBOBJECT'),
      external_id: cell(header, 'EXTNUMBER'),
      date: cell(header, 'ALDATE'),
      time: cell(header, 'ALTIME'),
      user: cell(header, 'ALUSER'),
      program: cell(header, 'ALPROG'),
      transaction: cell(header, 'ALTCODE'),
      counts: {
        all: count(header, 'MSG_CNT_AL'),
        abort: count(header, 'MSG_CNT_A'),
        error: count(header, 'MSG_CNT_E'),
        warning: count(header, 'MSG_CNT_W'),
        info: count(header, 'MSG_CNT_I'),
        success: count(header, 'MSG_CNT_S'),
      },
      ...(read !== undefined
        ? { messages: read.messages.map((m) => answered(m, byKey)) }
        : // A log the header counts no messages of has none to read, BALDAT
          // read or not; one whose BALDAT read failed is answered without.
          selection.messages &&
            !baldatFailed &&
            count(header, 'MSG_CNT_AL') === 0
          ? { messages: [] }
          : {}),
    });
  }
  const cuts = [
    cutOf('BALHDR', reads.headers),
    ...(reads.rows === undefined ? [] : [cutOf('BALDAT', reads.rows.preview)]),
    ...(reads.texts === undefined ? [] : [cutOf('T100', reads.texts)]),
  ].filter((cut): cut is string => cut !== undefined);
  const failed = reads.failed ?? [];
  return {
    ...(unread.length === 0 ? {} : { unread }),
    ...(failed.length === 0 ? {} : { failed }),
    ...(differs.length === 0 ? {} : { count_differs: differs }),
    ...(cuts.length === 0 ? {} : { incomplete: cuts.join('; ') }),
    logs,
  };
}

/** The width of a log number (`BALOGNR`). */
const LOG_NUMBER_LENGTH = 20;

/** A log number as stored: digits only and shorter, filled with leading zeros as SAP keeps it; anything else as given. */
function logNumber(value: string): string {
  for (const char of value) if (char < '0' || char > '9') return value;
  return value.padStart(LOG_NUMBER_LENGTH, '0');
}

/**
 * The selection of `args`: each criterion trimmed, a blank one not given;
 * the log number, object, subobject, program, transaction and user
 * upper-cased as SAP keeps them, the external ID as given; the language key
 * as stored (SAP's internal keys are of either case, `GetLongText`).
 */
function selectionOf(args: GetApplicationLogArgs): Selection {
  const criteria = new Map<Criterion, string>();
  for (const { argument } of CRITERIA) {
    const value = args[argument]?.trim();
    if (value === undefined || value === '') continue;
    criteria.set(
      argument,
      argument === 'external_id'
        ? value
        : argument === 'log_number'
          ? logNumber(value)
          : value.toUpperCase(),
    );
  }
  const dateFrom = args.date_from?.trim();
  const dateTo = args.date_to?.trim();
  const language = args.language?.trim();
  return {
    criteria,
    ...(dateFrom === undefined || dateFrom === '' ? {} : { dateFrom }),
    ...(dateTo === undefined || dateTo === '' ? {} : { dateTo }),
    ...(language === undefined || language === '' ? {} : { language }),
    messages: args.messages !== false,
  };
}

export async function handleGetApplicationLog(
  context: HandlerContext,
  args: GetApplicationLogArgs,
) {
  const { connection, logger } = context;
  const selection = selectionOf(args);
  if (
    selection.criteria.size === 0 &&
    selection.dateFrom === undefined &&
    selection.dateTo === undefined
  ) {
    // The schema's rule leaves none without a criterion; a caller past it
    // gets the rule's words, never a read of every log.
    return {
      isError: true,
      content: [{ type: 'text' as const, text: NO_CRITERION }],
    };
  }
  const read = (sqlQuery: string) =>
    withAdtHeaders(context, 'utils.getSqlQuery', (headers) =>
      createAdtClient(connection, logger)
        .getUtils(ourUtils)
        .getSqlQuery(
          {
            sql_query: sqlQuery,
            row_number: LARGEST_ROW_COUNT,
            ...(context.sqlLineBreak !== undefined && {
              lineBreak: context.sqlLineBreak,
            }),
          },
          { headers, analyse: analyseException },
        ),
    );
  const ctx = { tool: 'GetApplicationLog', detail: 'full' } as const;
  // What the chain read after the headers, for the projection: each log
  // decoded once, a later read's failure kept beside what was read.
  let rows: ApplicationLogReads['rows'];
  let texts: SqlPreview | undefined;
  const failed: FailedRead[] = [];
  const failure = (
    table: FailedRead['table'],
    error: Parameters<typeof answerFailure>[0],
  ) => {
    failed.push({
      table,
      words: FAILED_WORDS[table],
      error: answerPayload(answerFailure(error, ctx)),
    });
  };
  return answer(
    ctx,
    async () => {
      const head = await read(headerQuery(selection));
      if (!head.ok) return head;
      const chosen = selectedHeaders(selection, head.getResult().value.value);
      if (chosen.length === 0 || !selection.messages) return head;
      // A log without messages (`MSG_CNT_AL` 0) has no BALDAT rows to read.
      if (!chosen.some((row) => count(row, 'MSG_CNT_AL') !== 0)) return head;
      const data = await read(messagesQuery(selection));
      if (!data.ok) {
        failure('BALDAT', data.getError());
        return head;
      }
      const preview = data.getResult().value.value;
      rows = { preview, decoded: decodedLogs(chosen, preview) };
      if (selection.language === undefined) return head;
      const keys = messageKeys(rows.decoded);
      if (keys.size === 0) return head;
      const text = await read(textsQuery(selection.language, keys));
      if (!text.ok) {
        failure('T100', text.getError());
        return head;
      }
      texts = text.getResult().value.value;
      return head;
    },
    (reading) =>
      applicationLogAnswer(selection, {
        headers: reading.value,
        rows,
        texts,
        failed,
      }),
  );
}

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
 * the log handle, under the headers' own conditions. The preview refuses
 * `ORDER BY` (`sqlOrderBy.ts`), so the rows are sorted here. A pattern's
 * `*` is sent as `LIKE`'s `%` and the rows SAP answers are then held to the
 * pattern here. The selection is the caller's — at least one criterion —
 * and the row count asked of the preview is the largest SAP accepts. A log
 * whose clusters cannot be decoded is named unread with its number and the
 * reason, first in the answer.
 */
import * as z from 'zod';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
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
import { analyseException } from '../../../lib/readings';
import type { AdtReading } from '../../../lib/strategies/reading';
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

const dateField = (words: string) =>
  z
    .string()
    .refine((value) => isDate(value.trim()), {
      message: `${words} is a date as YYYYMMDD`,
    })
    .optional();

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
      log_number: z
        .string()
        .optional()
        .describe('Log number (LOGNUMBER), 20 digits.'),
      object: z
        .string()
        .optional()
        .describe('Log object (SLG0), or a pattern with * for any characters.'),
      subobject: z
        .string()
        .optional()
        .describe('Subobject, or a pattern with *.'),
      external_id: z
        .string()
        .optional()
        .describe('External ID (EXTNUMBER), or a pattern with *.'),
      program: z
        .string()
        .optional()
        .describe('Program that wrote the log (ALPROG), or a pattern with *.'),
      transaction: z
        .string()
        .optional()
        .describe('Transaction code (ALTCODE), or a pattern with *.'),
      user: z
        .string()
        .optional()
        .describe('User who wrote the log (ALUSER), or a pattern with *.'),
      date_from: dateField('date_from').describe(
        'Logs written on or after this date (ALDATE), YYYYMMDD.',
      ),
      date_to: dateField('date_to').describe(
        'Logs written on or before this date (ALDATE), YYYYMMDD.',
      ),
      language: z
        .string()
        .optional()
        .describe(
          "SAP's one-character language key of the message texts (T100), as stored. Not given: no texts, T100 not read.",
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

/** A log not read: its number, the reason, its words and the table it is about. */
export interface UnreadLog {
  readonly log_number: string;
  readonly reason: LogMessageRefusal;
  readonly words: string;
  readonly table?: string | undefined;
}

/** The answer: the logs not read first, then the logs. */
export interface ApplicationLogAnswer {
  readonly unread?: readonly UnreadLog[] | undefined;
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
  rows: SqlPreview | undefined,
): Map<string, Map<string, ClusterRow[]>> {
  const byHandle = new Map<string, Map<string, ClusterRow[]>>();
  for (const row of rows?.rows ?? []) {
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

/** The decoded messages of each selected log, or why a log's are not read. */
type Decoded = ReadonlyMap<
  string,
  | { readonly ok: true; readonly messages: readonly LogMessage[] }
  | {
      readonly ok: false;
      readonly reason: LogMessageRefusal;
      readonly table?: string | undefined;
    }
>;

/** The messages of every selected log, by log number; a log without messages (`MSG_CNT_AL` 0) has none to read. */
function decodedLogs(
  headers: readonly PreviewRow[],
  rows: SqlPreview | undefined,
): Decoded {
  const byHandle = rowsByHandle(rows);
  const decoded = new Map<
    string,
    | { ok: true; messages: readonly LogMessage[] }
    | { ok: false; reason: LogMessageRefusal; table?: string | undefined }
  >();
  for (const header of headers) {
    const blocks = byHandle.get(cell(header, 'LOG_HANDLE'));
    const number = cell(header, 'LOGNUMBER');
    if (blocks === undefined && count(header, 'MSG_CNT_AL') === 0) {
      decoded.set(number, { ok: true, messages: [] });
      continue;
    }
    const read = applicationLogMessages(blocks ?? new Map());
    decoded.set(
      number,
      read.ok
        ? { ok: true, messages: read.value }
        : {
            ok: false,
            reason: read.reason,
            ...(read.object === undefined ? {} : { table: read.object }),
          },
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

/** The short text of each class and number `T100` answered. */
function textsOf(texts: SqlPreview | undefined): Map<string, string> {
  const byKey = new Map<string, string>();
  for (const row of texts?.rows ?? []) {
    byKey.set(
      `${cell(row, 'ARBGB')}\u0000${cell(row, 'MSGNR')}`,
      cell(row, 'TEXT'),
    );
  }
  return byKey;
}

function answered(
  message: LogMessage,
  texts: ReadonlyMap<string, string> | undefined,
): AnsweredMessage {
  const short = texts?.get(
    `${message.messageClass}\u0000${message.messageNumber}`,
  );
  return {
    number: message.number,
    type: message.type,
    id: message.messageClass,
    msgno: message.messageNumber,
    ...(short === undefined
      ? {}
      : { text: messageText(short, message.variables) }),
    variables: message.variables,
    level: message.detailLevel,
    problem_class: message.problemClass,
    sort: message.sortCriterion,
    time_stamp: message.timeStamp,
    count: message.count,
    ...(message.context === undefined ? {} : { context: message.context }),
  };
}

/**
 * The answer from the `BALHDR` rows and, as read, the `BALDAT` and `T100`
 * rows: the headers held to the patterns, each log's clusters decoded, a
 * log that cannot be decoded named unread.
 */
export function applicationLogAnswer(
  selection: Selection,
  headers: SqlPreview,
  rows: SqlPreview | undefined,
  texts: SqlPreview | undefined,
): ApplicationLogAnswer {
  const chosen = selectedHeaders(selection, headers);
  const decoded = selection.messages
    ? decodedLogs(chosen, rows)
    : new Map<never, never>();
  const byKey = texts === undefined ? undefined : textsOf(texts);
  const logs: ApplicationLog[] = [];
  const unread: UnreadLog[] = [];
  for (const header of chosen) {
    const number = cell(header, 'LOGNUMBER');
    const read = decoded.get(number);
    if (read !== undefined && !read.ok) {
      unread.push({
        log_number: number,
        reason: read.reason,
        words: LOG_REFUSAL_WORDS[read.reason],
        ...(read.table === undefined ? {} : { table: read.table }),
      });
      continue;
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
      ...(read === undefined
        ? {}
        : { messages: read.messages.map((m) => answered(m, byKey)) }),
    });
  }
  const cuts = [
    cutOf('BALHDR', headers),
    ...(rows === undefined ? [] : [cutOf('BALDAT', rows)]),
    ...(texts === undefined ? [] : [cutOf('T100', texts)]),
  ].filter((cut): cut is string => cut !== undefined);
  return {
    ...(unread.length === 0 ? {} : { unread }),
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
  // Each read's reading, kept for the projection of the last one.
  let headers: AdtReading<SqlPreview> | undefined;
  let rows: AdtReading<SqlPreview> | undefined;
  let last: 'headers' | 'rows' | 'texts' = 'headers';
  return answer(
    { tool: 'GetApplicationLog', detail: 'full' },
    async () => {
      const head = await read(headerQuery(selection));
      if (!head.ok) return head;
      headers = head.getResult().value;
      const chosen = selectedHeaders(selection, headers.value);
      if (chosen.length === 0 || !selection.messages) return head;
      // A log without messages (`MSG_CNT_AL` 0) has no BALDAT rows to read.
      const any = chosen.some((row) => count(row, 'MSG_CNT_AL') !== 0);
      if (!any) return head;
      last = 'rows';
      const data = await read(messagesQuery(selection));
      if (!data.ok || selection.language === undefined) return data;
      rows = data.getResult().value;
      const keys = messageKeys(decodedLogs(chosen, rows.value));
      if (keys.size === 0) return data;
      last = 'texts';
      return read(textsQuery(selection.language, keys));
    },
    (reading) => {
      if (headers === undefined || last === 'headers') {
        return applicationLogAnswer(
          selection,
          reading.value,
          undefined,
          undefined,
        );
      }
      if (last === 'rows' || rows === undefined) {
        return applicationLogAnswer(
          selection,
          headers.value,
          reading.value,
          undefined,
        );
      }
      return applicationLogAnswer(
        selection,
        headers.value,
        rows.value,
        reading.value,
      );
    },
  );
}

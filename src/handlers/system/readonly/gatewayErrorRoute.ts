/**
 * The SAP Gateway error log beyond what ADT serves of it.
 *
 * **What ADT serves** (measured on premise, 2026-12-25): `gw/errorlog`
 * answers the newest entries only — 13 entries of 12 minutes, all of one
 * day, while `/IWFND/SU_ERRLOG` held 71 rows and `/IWBEP/SU_ERRLOG` 26 over
 * the twelve days before; on 2026-12-22 the bench read 20, all of that day.
 * It ignores `from` and `to` (`from=20261201000000&to=20261220000000`
 * answered the same 13), refuses a `timestamp` condition in `$query` (`400
 * ExceptionInvalidData`, every form tried), and a `$top` above what it
 * serves changes nothing (`$top=100` the same 13; `$top=5` five). It does
 * filter by `service_name` and `username` in `$query`, among the entries it
 * serves. The feed's source reads both tables `UP TO <page size> ROWS`
 * (`/IWBEP/CL_ERROR_LOG_FEED_PROV->read_error_log_int`,
 * `/IWFND/CL_MONI_ERROR_LOG->get_entries_by_osql`).
 *
 * **So**, when a call asks for a time window ADT's answer does not reach —
 * its oldest entry is newer than `from`, or no `from` is given beside `to`
 * — the errors are read from the two tables, where the table lists allow
 * them (`OPTIONAL_TABLES`, `HandlerContext.readableTables`) and the system
 * serves the data preview; the answer names its route (`adt` or `sql`). Where
 * they are not read, the answer is ADT's, and it says first that it is
 * partial, what ADT served and how to read the rest.
 */

import { GATEWAY_ERROR_TABLES } from '../../../lib/access/checkedArguments';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answerFailure, answerPayload } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { isOperand } from '../../../lib/dumpFilters';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { isAsciiDigits } from '../../../lib/plainText';
import {
  analyseException,
  type IGatewayErrorEntry,
} from '../../../lib/readings';
import { ourUtils } from '../../../lib/strategies/resultSets';
import type { SqlPreview } from '../../../lib/strategies/sqlPreview';
import { LARGEST_ROW_COUNT } from './handleGetLongText';

/** What a Gateway error list is asked for: its time window and its filters. */
export interface GatewayWindow {
  /** `YYYYMMDDHHMMSS`, UTC, inclusive. */
  readonly from?: string | undefined;
  /** `YYYYMMDDHHMMSS`, UTC, inclusive of the second. */
  readonly to?: string | undefined;
  readonly user?: string | undefined;
  readonly service?: string | undefined;
}

/** Where the errors answered were read. */
export type GatewayRoute = 'adt' | 'sql';

/** The errors answered, where they were read, and why they may not be all. */
export interface RoutedGatewayErrors {
  readonly route: GatewayRoute;
  /** Said first: the answer may not hold every error asked for — why, and how to read the rest. */
  readonly partial?: string | undefined;
  readonly errors: readonly IGatewayErrorEntry[];
}

/**
 * The refusal of a window that cannot be sent: a `from` or `to` that is not
 * `YYYYMMDDHHMMSS`, a `user` or `service` that is not one operand of ADT's
 * `$query`; `undefined`: it can.
 */
export function gatewayWindowRefusal(
  window: GatewayWindow,
): string | undefined {
  for (const [name, value] of [
    ['from', window.from],
    ['to', window.to],
  ] as const) {
    if (value === undefined) continue;
    if (value.length !== 14 || !isAsciiDigits(value)) {
      return `${name} must be YYYYMMDDHHMMSS (14 digits, UTC): "${value}"`;
    }
  }
  for (const [name, value] of [
    ['user', window.user],
    ['service', window.service],
  ] as const) {
    const given = value?.trim();
    if (given && !isOperand(given)) {
      return `${name} must not contain blanks, commas or parentheses: "${given}"`;
    }
  }
  return undefined;
}

/** `YYYYMMDDHHMMSS` as the ISO-8601 instant ADT's entries carry (`2026-12-24T12:27:25Z`). */
export function isoOf(stamp: string): string {
  return `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(8, 10)}:${stamp.slice(10, 12)}:${stamp.slice(12, 14)}Z`;
}

/** The second after `stamp` (`YYYYMMDDHHMMSS`, UTC), in the same form. */
function secondAfter(stamp: string): string {
  const next = new Date(Date.parse(isoOf(stamp)) + 1000);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${next.getUTCFullYear()}${two(next.getUTCMonth() + 1)}${two(next.getUTCDate())}${two(next.getUTCHours())}${two(next.getUTCMinutes())}${two(next.getUTCSeconds())}`;
}

/** The ADT `$query` of the window's filters, or nothing when none is given. */
export function gatewayQueryOf(window: GatewayWindow): string | undefined {
  const conditions = [
    ...(window.user?.trim()
      ? [`equals ( username , ${window.user.trim()} )`]
      : []),
    ...(window.service?.trim()
      ? [`equals ( service_name , ${window.service.trim()} )`]
      : []),
  ];
  return conditions.length === 0
    ? undefined
    : `and ( ${conditions.join(' , ')} )`;
}

/** Each table: the type its errors carry, the kind its detail is read under, and whether it has an HTTP status. */
const TABLE_KINDS: Readonly<
  Record<
    (typeof GATEWAY_ERROR_TABLES)[number],
    { type: string; detailKind: string; httpStatus: boolean }
  >
> = {
  // The viewer's kind segment on premise: `FrontendError`, `BackendError`
  // (the feed's own ids, measured 2026-12-25); `/IWBEP/SU_ERRLOG` has no
  // `HTTP_STATUS` column (measured: "Unknown column name").
  '/IWFND/SU_ERRLOG': {
    type: 'Frontend Error',
    detailKind: 'FrontendError',
    httpStatus: true,
  },
  '/IWBEP/SU_ERRLOG': {
    type: 'Backend Error',
    detailKind: 'BackendError',
    httpStatus: false,
  },
};

/** `value` as an ABAP SQL literal: quoted, a quote inside doubled. */
function literal(value: string): string {
  let quoted = "'";
  for (const char of value) quoted += char === "'" ? "''" : char;
  return `${quoted}'`;
}

/** The read of one table for the window: every error in it, under the filters. */
export function gatewayTableQuery(
  table: (typeof GATEWAY_ERROR_TABLES)[number],
  window: GatewayWindow,
): string {
  const columns = [
    'OPID',
    'SUBNO',
    'TIMESTAMP',
    'USERNAME',
    ...(TABLE_KINDS[table].httpStatus ? ['HTTP_STATUS'] : []),
    'SERVICE_NAME',
    'T100_MSGID',
    'T100_MSGNO',
    'ERROR_TEXT',
    'SOURCE_PROGRAM',
  ];
  const conditions = [
    ...(window.from === undefined ? [] : [`TIMESTAMP >= ${window.from}`]),
    // `TIMESTAMP` is a long timestamp (fractions of a second): the whole
    // second `to` names is below the next one. A decimal literal is refused
    // by the data preview ("Only one SELECT statement is allowed", measured).
    ...(window.to === undefined
      ? []
      : [`TIMESTAMP < ${secondAfter(window.to)}`]),
    ...(window.user?.trim()
      ? [`USERNAME = ${literal(window.user.trim().toUpperCase())}`]
      : []),
    ...(window.service?.trim()
      ? [`SERVICE_NAME = ${literal(window.service.trim().toUpperCase())}`]
      : []),
  ];
  return [
    `SELECT ${columns.join(', ')}`,
    `FROM ${table}`,
    ...(conditions.length === 0 ? [] : [`WHERE ${conditions.join(' AND ')}`]),
  ].join('\n');
}

/** A cell's text, trimmed; absent when blank. */
function cellOf(
  row: Readonly<Record<string, string | null>>,
  column: string,
): string | undefined {
  const value = row[column]?.trim();
  return value === undefined || value === '' ? undefined : value;
}

/** One table row as a Gateway error, the fields ADT's entries carry where the row has them. */
export function gatewayErrorOfRow(
  table: (typeof GATEWAY_ERROR_TABLES)[number],
  row: Readonly<Record<string, string | null>>,
): IGatewayErrorEntry {
  const kind = TABLE_KINDS[table];
  const opid = cellOf(row, 'OPID');
  const stamp = cellOf(row, 'TIMESTAMP')?.slice(0, 14);
  const messageClass = cellOf(row, 'T100_MSGID');
  const messageNumber = cellOf(row, 'T100_MSGNO');
  const fields: IGatewayErrorEntry = {
    type: kind.type,
    kind: kind.type,
    ...(opid === undefined
      ? {}
      : {
          opid,
          detailUri: `/sap/bc/adt/gw/errorlog/${kind.detailKind}/${encodeURIComponent(opid)}`,
        }),
    ...(stamp !== undefined && stamp.length === 14 && isAsciiDigits(stamp)
      ? { dateTime: isoOf(stamp) }
      : {}),
  };
  const username = cellOf(row, 'USERNAME');
  const httpStatus = cellOf(row, 'HTTP_STATUS');
  const shortText = cellOf(row, 'ERROR_TEXT');
  const serviceName = cellOf(row, 'SERVICE_NAME');
  const sourceProgram = cellOf(row, 'SOURCE_PROGRAM');
  return {
    ...fields,
    ...(username === undefined ? {} : { username }),
    ...(httpStatus === undefined ? {} : { httpStatus }),
    ...(messageClass === undefined
      ? {}
      : {
          messageCode:
            messageNumber === undefined
              ? messageClass
              : `${messageClass}/${messageNumber}`,
        }),
    ...(shortText === undefined ? {} : { shortText }),
    ...(serviceName === undefined ? {} : { serviceName }),
    ...(sourceProgram === undefined ? {} : { sourceProgram }),
  };
}

/** The newest first: by time, then as read. */
function newestFirst(
  errors: readonly IGatewayErrorEntry[],
): IGatewayErrorEntry[] {
  return [...errors].sort((a, b) =>
    (b.dateTime ?? '').localeCompare(a.dateTime ?? ''),
  );
}

/** The errors of `errors` inside the window: ADT answers some outside it, ignoring `from` and `to`. */
function insideWindow(
  errors: readonly IGatewayErrorEntry[],
  window: GatewayWindow,
): IGatewayErrorEntry[] {
  const from = window.from === undefined ? undefined : isoOf(window.from);
  const to = window.to === undefined ? undefined : isoOf(window.to);
  return errors.filter((error) => {
    const at = error.dateTime;
    if (at === undefined) return true;
    if (from !== undefined && at < from) return false;
    if (to !== undefined && at > to) return false;
    return true;
  });
}

/** What ADT served: how many, and the times of its oldest and newest. */
function servedWords(errors: readonly IGatewayErrorEntry[]): string {
  const times = errors
    .map((error) => error.dateTime)
    .filter((at): at is string => at !== undefined)
    .sort();
  const oldest = times[0];
  const newest = times[times.length - 1];
  if (errors.length === 0) return 'ADT serves no error';
  const span =
    oldest === undefined || newest === undefined
      ? ''
      : `, from ${oldest} to ${newest}`;
  return `ADT serves only the ${errors.length} newest errors${span}, and ignores from and to`;
}

/** The fixed words naming the tables. */
const TABLES_WORDS = GATEWAY_ERROR_TABLES.join(' and ');

/**
 * The errors the call answers: ADT's where they reach the window's start;
 * else the tables', where they may be read; else ADT's, said partial first.
 */
export async function routeGatewayErrors(
  context: HandlerContext,
  window: GatewayWindow,
  adt: readonly IGatewayErrorEntry[],
): Promise<RoutedGatewayErrors> {
  const served = servedWords(adt);
  const windowed = window.from !== undefined || window.to !== undefined;
  const oldest = adt
    .map((error) => error.dateTime)
    .filter((at): at is string => at !== undefined)
    .sort()[0];
  const reached =
    window.from !== undefined &&
    oldest !== undefined &&
    oldest <= isoOf(window.from);
  if (reached) return { route: 'adt', errors: insideWindow(adt, window) };
  if (!windowed) {
    return {
      route: 'adt',
      errors: adt,
      partial: `${served}; to read further back give from (and to): the errors are then read from ${TABLES_WORDS}, where the table lists allow them`,
    };
  }
  const adtPartial = (why: string): RoutedGatewayErrors => ({
    route: 'adt',
    errors: insideWindow(adt, window),
    partial: `${served}; ${why}`,
  });
  // A path that does not check the table lists reads none of them, and
  // says so in its own words, not as a refusal of the lists.
  if (context.readableTables === undefined) {
    return adtPartial(
      `${TABLES_WORDS}, which hold the rest, are not read: this call came by a path that does not check the table lists`,
    );
  }
  const readable = await context.readableTables();
  const tables = GATEWAY_ERROR_TABLES.filter((table) =>
    readable.includes(table),
  );
  const notRead = GATEWAY_ERROR_TABLES.filter(
    (table) => !readable.includes(table),
  );
  if (tables.length === 0) {
    return adtPartial(
      `${TABLES_WORDS}, which hold the rest, are not read: the table lists do not allow them`,
    );
  }
  if (context.capabilities?.['datapreview/freestyle'].state === 'not-served') {
    return adtPartial(
      `${TABLES_WORDS}, which hold the rest, are not read: this system does not serve the free-style data preview`,
    );
  }
  const errors: IGatewayErrorEntry[] = [];
  const failed: string[] = [];
  for (const table of tables) {
    const read = await readTable(context, gatewayTableQuery(table, window));
    if (!read.ok) {
      failed.push(`${table}: ${JSON.stringify(read.error)}`);
      continue;
    }
    const preview = read.preview;
    errors.push(...preview.rows.map((row) => gatewayErrorOfRow(table, row)));
    if (
      preview.total_rows !== undefined &&
      preview.total_rows > preview.rows.length
    ) {
      failed.push(
        `${table}: SAP answered ${preview.rows.length} of ${preview.total_rows} rows`,
      );
    }
  }
  if (failed.length === tables.length && errors.length === 0) {
    return adtPartial(
      `${TABLES_WORDS}, which hold the rest, could not be read: ${failed.join('; ')}`,
    );
  }
  const gaps = [
    ...notRead.map(
      (table) => `${table} is not read: the table lists do not allow it`,
    ),
    ...failed,
  ];
  return {
    route: 'sql',
    errors: newestFirst(errors),
    ...(gaps.length === 0 ? {} : { partial: gaps.join('; ') }),
  };
}

/** One table read through the free-style data preview: its rows, or SAP's answer. */
async function readTable(
  context: HandlerContext,
  sqlQuery: string,
): Promise<
  | { readonly ok: true; readonly preview: SqlPreview }
  | { readonly ok: false; readonly error: ReturnType<typeof answerPayload> }
> {
  const { connection, logger } = context;
  const read = await withAdtHeaders(context, 'utils.getSqlQuery', (headers) =>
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
  if (!read.ok) {
    return {
      ok: false,
      error: answerPayload(
        answerFailure(read.getError(), {
          tool: 'RuntimeGetGatewayErrorLog',
          detail: 'terse',
        }),
      ),
    };
  }
  return { ok: true, preview: read.getResult().value.value };
}

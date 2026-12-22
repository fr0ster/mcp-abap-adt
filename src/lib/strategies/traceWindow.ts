import type {
  IAbapTraceDbAccess,
  IAbapTraceDbAccesses,
  IAbapTraceHitList,
  IAbapTraceHitListEntry,
  IAbapTraceStatement,
  IAbapTraceStatements,
} from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';

/**
 * The window a trace view's read answers: a filter by name, then a page of
 * what it keeps — the repository's paging convention of the outline index
 * (`limit` and a zero-based `offset`, the answer's `next_offset` where more
 * follows). Absent `limit`, the whole view as SAP answered it: the server
 * chooses no bound of its own, the consumer pages.
 */
export const TRACE_WINDOW_SHAPE = {
  name: z
    .string()
    .optional()
    .describe(
      'Keep the items whose name holds this text, case ignored: a hit list item by its description and its calling and called programs, a statement by its text and its calling program, a database access by its table and its SQL.',
    ),
  limit: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      'Most items of the view in one page, after the name filter; absent, every item.',
    ),
  offset: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe(
      'Zero-based position of the page in the items kept. Requires limit. Use next_offset from the previous page with the same filters.',
    ),
};

/** What {@link TRACE_WINDOW_SHAPE} adds to a trace read's arguments. */
export interface TraceWindowArgs {
  readonly name?: string | undefined;
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
}

/** The refusal of an `offset` given without `limit`, in fixed words; `undefined` when the window is whole. */
export function traceWindowRefusal(args: TraceWindowArgs): string | undefined {
  return args.offset !== undefined && args.limit === undefined
    ? 'offset requires limit: give limit, the most items of one page'
    : undefined;
}

/** Whether `text` holds `wanted`, case ignored: plain text. */
function holds(text: string | undefined, wanted: string): boolean {
  return text !== undefined && text.toUpperCase().includes(wanted);
}

function hitHolds(entry: IAbapTraceHitListEntry, wanted: string): boolean {
  return (
    holds(entry.description, wanted) ||
    holds(entry.callingProgram?.name, wanted) ||
    holds(entry.calledProgram?.name, wanted)
  );
}

function statementHolds(statement: IAbapTraceStatement, wanted: string) {
  return (
    holds(statement.text, wanted) ||
    holds(statement.callingProgram?.name, wanted)
  );
}

function accessHolds(access: IAbapTraceDbAccess, wanted: string): boolean {
  return holds(access.tableName, wanted) || holds(access.statement, wanted);
}

/** The page of the kept items, and where the next begins. */
interface Page<T> {
  readonly items: T[];
  readonly total: number;
  readonly offset: number;
  readonly next_offset?: number;
}

function pageOf<T>(
  items: readonly T[],
  keep: (item: T, wanted: string) => boolean,
  args: TraceWindowArgs,
): Page<T> {
  const wanted = args.name?.toUpperCase();
  const kept =
    wanted === undefined || wanted === ''
      ? [...items]
      : items.filter((item) => keep(item, wanted));
  const offset = args.offset ?? 0;
  const end = Math.min(kept.length, offset + (args.limit ?? kept.length));
  return {
    items: kept.slice(offset, end),
    total: kept.length,
    offset,
    ...(end < kept.length ? { next_offset: end } : {}),
  };
}

/** How many items the view holds after the filter, the page's place, and where the next begins. */
export interface TraceWindow {
  readonly total: number;
  readonly offset: number;
  readonly next_offset?: number;
}

/** A trace view's data as the profiler reads it. */
export type TraceViewData =
  | IAbapTraceHitList
  | IAbapTraceStatements
  | IAbapTraceDbAccesses;

/** The view's data with only the page kept, and the window it is. */
export interface WindowedView<D extends TraceViewData> {
  readonly payload: D;
  readonly window: TraceWindow;
}

function windowOf<T>(page: Page<T>): TraceWindow {
  return {
    total: page.total,
    offset: page.offset,
    ...(page.next_offset === undefined
      ? {}
      : { next_offset: page.next_offset }),
  };
}

/** The hit list's page. */
export function hitListWindow(
  payload: IAbapTraceHitList,
  args: TraceWindowArgs,
): WindowedView<IAbapTraceHitList> {
  const page = pageOf(payload.entries, hitHolds, args);
  return {
    payload: { ...payload, entries: page.items },
    window: windowOf(page),
  };
}

/** The statements' page. */
export function statementsWindow(
  payload: IAbapTraceStatements,
  args: TraceWindowArgs,
): WindowedView<IAbapTraceStatements> {
  const page = pageOf(payload.statements, statementHolds, args);
  return {
    payload: { ...payload, statements: page.items },
    window: windowOf(page),
  };
}

/** The database accesses' page. */
export function dbAccessesWindow(
  payload: IAbapTraceDbAccesses,
  args: TraceWindowArgs,
): WindowedView<IAbapTraceDbAccesses> {
  const page = pageOf(payload.accesses, accessHolds, args);
  return {
    payload: { ...payload, accesses: page.items },
    window: windowOf(page),
  };
}

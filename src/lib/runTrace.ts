/**
 * The trace a profiled run wrote, found in the trace list.
 *
 * SAP answers a profiled run with the run's output alone: the id of the trace
 * is not in it, and a trace names no profiler id. The run is synchronous and
 * its trace is closed before it answers, so the run's trace is the one of the
 * object recorded not before the run began. One read of the list, after the
 * run; nothing is asked again.
 *
 * The run's begin is on the system's clock: the time the list was written
 * (the feed's own) less what passed here since the run was sent. Traces are
 * recorded to the second, so the begin is taken to the second too.
 *
 * The run succeeded whatever is found: its output is answered, and a trace
 * not found, or several that cannot be told apart, is said beside it.
 */

import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import type { HandlerContext } from './handlers/interfaces';
import {
  analyseException,
  type IAbapTraceEntry,
  type IAbapTraceFeed,
  profilerTraceFeed,
} from './readings';
import { ourProfiler } from './strategies/resultSets';

/** One trace in short; its views are read by `trace_id`. */
export interface RunTraceSummary {
  readonly trace_id: string;
  readonly title?: string;
  readonly recorded_at: string;
  readonly user: string;
  readonly state: string;
  readonly runtime: number;
  readonly runtime_abap: number;
  readonly runtime_system: number;
  readonly runtime_database: number;
}

/** What is known of the run's trace: it, why there is none, or the several. */
export type RunTrace =
  | RunTraceSummary
  | { readonly no_trace: string }
  | {
      readonly not_told_apart: string;
      readonly traces: readonly RunTraceSummary[];
    };

const summaryOf = (entry: IAbapTraceEntry): RunTraceSummary => ({
  trace_id: entry.id,
  ...(entry.title === undefined ? {} : { title: entry.title }),
  recorded_at: entry.recordedAt,
  user: entry.user,
  state: entry.state.text,
  runtime: entry.runtime,
  runtime_abap: entry.runtimeABAP,
  runtime_system: entry.runtimeSystem,
  runtime_database: entry.runtimeDatabase,
});

/** The trace of a run of `objectName` that was sent `elapsedMs` before `feed` was read. */
export function runTraceIn(
  feed: IAbapTraceFeed,
  objectName: string,
  elapsedMs: number,
): RunTrace {
  const readAt = Date.parse(feed.readAt ?? '');
  if (Number.isNaN(readAt)) {
    return {
      no_trace:
        'The trace list states no time of its own, so the trace of this run cannot be told from older ones.',
    };
  }
  const begun = Math.floor((readAt - elapsedMs) / 1000) * 1000;
  const found = feed.entries
    .filter(
      (entry) =>
        entry.objectName === objectName &&
        Date.parse(entry.recordedAt) >= begun,
    )
    .map(summaryOf);
  const [one, another] = found;
  if (one === undefined) {
    return {
      no_trace: `The trace list holds no trace of ${objectName} recorded since this run began.`,
    };
  }
  return another === undefined
    ? one
    : {
        not_told_apart:
          'The object was traced more than once since this run began; which trace is of this run is not stated.',
        traces: found,
      };
}

/** Reads the trace list once and finds the trace of the run begun at `startedAt` (`performance.now()`). */
export async function findRunTrace(
  { connection, logger }: HandlerContext,
  objectName: string,
  startedAt: number,
): Promise<RunTrace> {
  const notRead = (why: string): RunTrace => ({
    no_trace: `The run ended; the trace list was not read: ${why}`,
  });
  try {
    const list = await new AdtRuntimeClient(connection, logger)
      .getProfiler({ ...ourProfiler, list: profilerTraceFeed })
      .list({ analyse: analyseException });
    return list.ok
      ? runTraceIn(
          list.getResult().value,
          objectName,
          performance.now() - startedAt,
        )
      : notRead(list.getError().message);
  } catch (error) {
    // The run is done and its output must be answered.
    return notRead(error instanceof Error ? error.message : String(error));
  }
}

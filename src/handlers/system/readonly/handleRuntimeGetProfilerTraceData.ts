import { AdtRuntimeClient } from '@mcp-abap-adt/adt-clients';
import {
  analyseException,
  type IAbapTraceDbAccesses,
  type IAbapTraceHitList,
  type IAbapTraceStatements,
} from '@mcp-abap-adt/adt-strategies';
import * as z from 'zod';
import { answer } from '../../../lib/answer';
import {
  longRunning,
  purpose,
  toolDescription,
} from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { LONG_BACKGROUND_FIELD } from '../../../lib/longTools';
import { ourProfiler } from '../../../lib/strategies/resultSets';
import {
  dbAccessesWindow,
  hitListWindow,
  statementsWindow,
  TRACE_WINDOW_SHAPE,
  type TraceViewData,
  type TraceWindow,
  traceWindowRefusal,
} from '../../../lib/strategies/traceWindow';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'RuntimeGetProfilerTraceData',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      tag: 'read-only',
      purpose: purpose(
        'Reads one view of an ABAP profiler trace: its hit list, its statements or its database accesses.',
      ),
      notes: [longRunning],
    }),
  ),
  inputSchema: z.object({
    background: LONG_BACKGROUND_FIELD,
    trace_id_or_uri: requiredText(
      'Parameter "trace_id_or_uri" is required',
    ).describe('Profiler trace ID or full ADT trace URI.'),
    view: z
      .enum(['hitlist', 'statements', 'db_accesses'])
      .describe('Trace view to retrieve.'),
    with_system_events: z
      .boolean()
      .optional()
      .describe('Include system events.'),
    id: z
      .number()
      .optional()
      .describe('Statement node ID (for statements view).'),
    with_details: z
      .boolean()
      .optional()
      .describe('Include statement details (for statements view).'),
    auto_drill_down_threshold: z
      .number()
      .optional()
      .describe('Auto drill-down threshold (for statements view).'),
    ...TRACE_WINDOW_SHAPE,
  }),
} as const;

type RuntimeGetProfilerTraceDataArgs = z.output<
  typeof TOOL_DEFINITION.inputSchema
>;

export async function handleRuntimeGetProfilerTraceData(
  context: HandlerContext,
  args: RuntimeGetProfilerTraceDataArgs,
) {
  const { connection, logger } = context;

  const profiler = new AdtRuntimeClient(connection, logger).getProfiler(
    ourProfiler,
  );
  const view = args.view;
  const traceIdOrUri = args.trace_id_or_uri;
  const refused = traceWindowRefusal(args);
  if (refused !== undefined) return return_error(new Error(refused));

  // `getHitList`/`getStatements`/`getDbAccesses` are gone: `IProfiler` since
  // 31.0.0 composes `ITraceReading<IAbapTraceViews>`, one `read(traceId,
  // view, options)` over three named views instead of three methods. Each
  // view already answers its typed, parsed shape (`IAbapTraceHitList`'s
  // `entries`, `IAbapTraceStatements`'s `statements`,
  // `IAbapTraceDbAccesses`'s `accesses`) — there is no XML left here for
  // `parseRuntimePayloadToJson` to read, so it is dropped along with
  // `status`/`statusText`/`headers`/`config`, which the envelope no longer
  // carries. `view` maps `db_accesses` (this tool's own snake_case) onto the
  // library's `dbAccesses` view key; `hitlist`/`statements` are spelled the
  // same on both sides.
  //
  // Three separate `answer()` calls, not one `call()` with a branch per
  // view: each keeps `read<K>`'s own instantiation (`IAbapTraceHitList` /
  // `IAbapTraceStatements` / `IAbapTraceDbAccesses`, adt-strategies' readings
  // of the three views) all the way to `answer()`; the projection takes any
  // of the three and reads no field of it.
  // The view is read whole — SAP pages none of them — and the window the
  // caller asked for (`name`, `limit`, `offset`) is cut from it here.
  const project = <D extends TraceViewData>(windowed: {
    payload: D;
    window: TraceWindow;
  }) => traceDataAnswer(traceIdOrUri, view, windowed.payload, windowed.window);
  const ctx = { tool: 'RuntimeGetProfilerTraceData', detail: 'terse' as const };

  if (view === 'hitlist') {
    return answer(
      ctx,
      () =>
        profiler.read(traceIdOrUri, 'hitlist', {
          analyse: analyseException,
          withSystemEvents: args.with_system_events,
        }),
      (payload: IAbapTraceHitList) => project(hitListWindow(payload, args)),
    );
  }
  if (view === 'statements') {
    return answer(
      ctx,
      () =>
        profiler.read(traceIdOrUri, 'statements', {
          analyse: analyseException,
          id: args.id,
          withDetails: args.with_details,
          autoDrillDownThreshold: args.auto_drill_down_threshold,
          withSystemEvents: args.with_system_events,
        }),
      (payload: IAbapTraceStatements) =>
        project(statementsWindow(payload, args)),
    );
  }
  return answer(
    ctx,
    () =>
      profiler.read(traceIdOrUri, 'dbAccesses', {
        analyse: analyseException,
        withSystemEvents: args.with_system_events,
      }),
    (payload: IAbapTraceDbAccesses) => project(dbAccessesWindow(payload, args)),
  );
}

/**
 * What a trace read answers: the trace, the view, the window — how many
 * items the view keeps after the name filter (`total`), the page's
 * `offset`, and `next_offset` where more follows — and the page's data.
 */
export function traceDataAnswer(
  traceIdOrUri: string,
  view: 'hitlist' | 'statements' | 'db_accesses',
  payload: TraceViewData,
  window: TraceWindow,
) {
  return {
    success: true,
    view,
    trace_id_or_uri: traceIdOrUri,
    ...window,
    payload,
  };
}

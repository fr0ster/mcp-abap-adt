import * as z from 'zod';
import { BACKGROUND_FIELD } from '../../../lib/backgroundRuns/tools';
/**
 * RuntimeRunClass Handler - Execute an ABAP class, optionally profiled
 *
 * Uses `new AdtExecutor(connection, logger).getClassExecutor()` from
 * @mcp-abap-adt/adt-clients 19 — not `createAdtClient` (see
 * `handleRuntimeRunProgram.ts` for the same door on the program side).
 *
 * **`runWithProfiling` was split, not deleted**, exactly as it was for
 * programs: `ClassExecutor`'s own doc comment says "Not `IClassExecutor` since
 * 19.0.0 ... a caller who wants the old member writes `scheduleTrace`, then
 * `runWithProfiler` with the id it answered."
 *
 * **The trace is found after the run.** 19 dropped `traceId` from the run
 * itself: SAP answers a run with its output alone. With `profile` the handler
 * schedules the trace, runs the class, then reads the trace list once and
 * answers the trace recorded since the run began, in short, or says there is
 * none (`findRunTrace`); the run's output is answered either way.
 *
 * `run_status`/`trace_requests_status` are gone in every case: `run` and
 * `runWithProfiler` answer `IAdtResponse<string>` and `ClassExecutor` takes no
 * result strategy, so there is no transport envelope left to read a status
 * from. See CHANGELOG.md.
 */

import { AdtExecutor } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { profilerTraceParameters } from '../../../lib/profilerTraceParameters';
import { analyseException } from '../../../lib/readings';
import { findRunTrace } from '../../../lib/runTrace';
import { ourClassExecutor } from '../../../lib/strategies/resultSets';
import {
  classPoolName,
  terseClassRun,
} from '../../../lib/strategies/runProjections';
import { sequence, succeededWith } from '../../../lib/strategies/sequence';
import { atStep } from '../../../lib/strategies/step';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'RuntimeRunClass',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription(
    runParts({
      purpose: purpose(
        'Runs an ABAP class implementing if_oo_adt_classrun and gives its console output, under the ABAP profiler when asked.',
      ),
    }),
  ),
  inputSchema: z.object({
    class_name: z.string().describe('ABAP class name to execute.'),
    background: BACKGROUND_FIELD,
    profile: z
      .boolean()
      .optional()
      .describe(
        "When true, schedules a profiler trace and runs the class under it; the answer carries the run's trace in short: its trace_id, when it was recorded and its runtime in microseconds, or that there is none. Read the trace by trace_id with RuntimeGetProfilerTraceData or RuntimeAnalyzeProfilerTrace. A long process is traced with background true: its answer, the trace_id in it, is read under the run_handle when the user asks. Default false.",
      ),
    description: z
      .string()
      .optional()
      .describe('Profiler trace description (only used when profile=true).'),
    all_procedural_units: z.boolean().optional(),
    all_misc_abap_statements: z.boolean().optional(),
    all_internal_table_events: z.boolean().optional(),
    all_dynpro_events: z.boolean().optional(),
    aggregate: z.boolean().optional(),
    explicit_on_off: z.boolean().optional(),
    with_rfc_tracing: z.boolean().optional(),
    all_system_kernel_events: z.boolean().optional(),
    sql_trace: z.boolean().optional(),
    all_db_events: z.boolean().optional(),
    max_size_for_trace_file: z.number().optional(),
    amdp_trace: z.boolean().optional(),
    max_time_for_tracing: z.number().optional(),
  }),
} as const;

type RuntimeRunClassArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleRuntimeRunClass(
  context: HandlerContext,
  args: RuntimeRunClassArgs,
) {
  const { connection, logger } = context;

  if (!args?.class_name) {
    return return_error(new Error('Parameter "class_name" is required'));
  }

  const className = args.class_name.trim().toUpperCase();
  const executor = new AdtExecutor(connection, logger);
  const classExecutor = executor.getClassExecutor(ourClassExecutor);

  if (!args.profile) {
    // No `AdtRuntimeClient`, no profiler feed touched — a plain run does not
    // search for a trace it never asked for.
    return answer(
      { tool: 'RuntimeRunClass', detail: 'terse' },
      () => classExecutor.run({ className }, { analyse: analyseException }),
      (output: string) => terseClassRun({ className, output }),
    );
  }

  const profilerParameters = profilerTraceParameters(args);

  return answer(
    { tool: 'RuntimeRunClass', detail: 'terse' },
    async () => {
      // Schedule, then run. `sequence` hands the id to the next step and
      // then forgets it, so it is captured here — the projection needs it and
      // cannot reach back into a finished sequence.
      let profilerId = '';
      let startedAt = 0;
      const ran = await sequence(
        atStep('schedule trace', () =>
          withAdtHeaders(context, 'classExecutor.scheduleTrace', (headers) =>
            classExecutor.scheduleTrace({
              ...profilerParameters,
              analyse: analyseException,
              headers,
            }),
          ),
        ),
        atStep('run with profiler', (id: string) => {
          profilerId = id;
          startedAt = performance.now();
          return classExecutor.runWithProfiler(
            { className },
            { analyse: analyseException, profilerId: id },
          );
        }),
      );
      if (!ran.ok) return ran;

      return succeededWith({
        className,
        output: ran.getResult().value,
        profilerId,
        trace: await findRunTrace(context, classPoolName(className), startedAt),
      });
    },
    terseClassRun,
  );
}

/**
 * A class run in one request (compact `HandlerRun` `run`; spec §4.6, one
 * ADT request per tool call).
 *
 * With `profiler_id`: `POST /oo/classrun/{name}?profilerId=…` under the trace
 * the caller scheduled, then one read of the trace list (`findRunTrace`).
 * Without it: the one plain `POST /oo/classrun/{name}`. An empty
 * `profiler_id` is refused before any request; a failure is the method's
 * error plus `step`.
 */
export async function handleRuntimeRunClassUnderProfiler(
  context: HandlerContext,
  args: {
    class_name?: string | undefined;
    profiler_id?: string | undefined;
  },
  tool: string,
) {
  const { connection, logger } = context;
  if (!args?.class_name) {
    return return_error(new Error('Parameter "class_name" is required'));
  }
  const profilerId = args.profiler_id;
  if (
    profilerId !== undefined &&
    (typeof profilerId !== 'string' || profilerId === '')
  ) {
    return return_error(
      new Error('Parameter "profiler_id", when given, must not be empty'),
    );
  }
  const className = args.class_name.trim().toUpperCase();
  const classExecutor = new AdtExecutor(connection, logger).getClassExecutor(
    ourClassExecutor,
  );
  if (profilerId === undefined) {
    return answer(
      { tool, detail: 'terse' },
      atStep('run class', () =>
        classExecutor.run({ className }, { analyse: analyseException }),
      ),
      (output: string) => terseClassRun({ className, output }),
    );
  }
  return answer(
    { tool, detail: 'terse' },
    async () => {
      const startedAt = performance.now();
      const ran = await atStep('run with profiler', () =>
        classExecutor.runWithProfiler(
          { className },
          { analyse: analyseException, profilerId },
        ),
      )();
      if (!ran.ok) return ran;
      return succeededWith({
        className,
        output: ran.getResult().value,
        profilerId,
        trace: await findRunTrace(context, classPoolName(className), startedAt),
      });
    },
    terseClassRun,
  );
}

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
 * **This family does not look for the trace.** 19 also dropped `traceId` from
 * the run itself — `IAdtExecutors.d.ts`: "a run cannot promise a trace that
 * may not exist yet, may never exist, and may be read a week later." With
 * `profile` the handler schedules the trace, runs the class and answers the
 * profiler id and the object name SAP gives the run's trace entries
 * (`classPoolName`); it reads no trace list, before or after. The consumer
 * finds the trace with `RuntimeListProfilerTraceFiles` (resource-store spec
 * §9).
 *
 * `run_status`/`trace_requests_status` are gone in every case: `run` and
 * `runWithProfiler` answer `IAdtResponse<string>` and `ClassExecutor` takes no
 * result strategy, so there is no transport envelope left to read a status
 * from. See CHANGELOG.md.
 */

import { AdtExecutor } from '@mcp-abap-adt/adt-clients';
import { analyseException } from '@mcp-abap-adt/adt-strategies';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { purpose, toolDescription } from '../../../lib/description';
import { runParts } from '../../../lib/description/runs';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { profilerTraceParameters } from '../../../lib/profilerTraceParameters';
import { ourClassExecutor } from '../../../lib/strategies/resultSets';
import { terseClassRun } from '../../../lib/strategies/runProjections';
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
        "When true, schedules a profiler trace and runs the class under it; the answer carries profiler_id (the scheduled trace parameters) and object_name (the name SAP gives the run's trace entries). SAP writes the trace after the run, and a trace entry carries no profiler id: the run's trace is the newest entry of RuntimeListProfilerTraceFiles for that object_name and your user that appeared after this call. Another run of the same class by the same user in between cannot be told apart. Read the trace with RuntimeGetProfilerTraceData or RuntimeAnalyzeProfilerTrace. No timestamp is answered. Default false.",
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
      });
    },
    terseClassRun,
  );
}

/**
 * A class run in one request (compact `HandlerProfileRun`; spec §4.6, one
 * ADT request per tool call).
 *
 * With `profiler_id`: the one `POST /oo/classrun/{name}?profilerId=…` under
 * the trace the caller scheduled — no schedule, no trace list. Without it: the one plain `POST /oo/classrun/{name}`. An empty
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
    atStep('run with profiler', () =>
      classExecutor.runWithProfiler(
        { className },
        { analyse: analyseException, profilerId },
      ),
    ),
    (output: string) => terseClassRun({ className, output, profilerId }),
  );
}

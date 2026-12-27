/**
 * `HandlerRun` (spec §7, §12; the run split of 2026-12-27): every run —
 * a class or a report, under a scheduled profiler trace or plain; the
 * schedule of that trace; the ABAP Unit run; the ATC run. Each action is
 * the call of the tool it was (§4.6: one ADT request per call). The traces
 * a run writes are read through HandlerRead (`RUNTIME_PROFILE`); the
 * unit-test and ATC runs' status and results through HandlerTest.
 *
 * The set `ro` serves it too: a run changes no development object (SC14).
 */

import {
  atcRunObjects,
  HANDLER_RUN,
  type HandlerRunArgs,
  handlerRunToolDefinition,
  RUN_ACTIONS,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  compactAnswer,
  defineTool,
  type HandlerContext,
} from '@mcp-abap-adt/lib/handlers';
import {
  handleRunATC,
  READ_DEFINITIONS,
} from '@mcp-abap-adt/lib/handlers/read';
import {
  handleRuntimeRunClassUnderProfiler,
  handleRuntimeRunProgramUnderProfiler,
  handleScheduleProfilerTraceOnce,
  handleStartUnitTestRun,
} from '@mcp-abap-adt/lib/handlers/write';

/** RunATC's entry: its schema parses the call it is handed. */
const ATC_RUN = defineTool(READ_DEFINITIONS.RunATC, handleRunATC);

// No run answers a listing (RunATC declares none): HandlerRun declares none.
export const TOOL_DEFINITION = handlerRunToolDefinition(RUN_ACTIONS);

/**
 * `run`: the one run of a class or a report, under the caller's
 * `profiler_id` when given, plain without it — finding the trace the run
 * wrote is HandlerRead's `traces`. `schedule`: the one schedule request.
 * `unit_run`: the ABAP Unit run. `atc_run`: the ATC run of the items given.
 */
export async function handleHandlerRun(
  context: HandlerContext,
  args: HandlerRunArgs,
) {
  switch (args.action) {
    case 'run':
      // Required for run (SC12): the contract refuses a call without them.
      return args.object_type === 'CLASS'
        ? handleRuntimeRunClassUnderProfiler(
            context,
            { class_name: args.object_name, profiler_id: args.profiler_id },
            HANDLER_RUN,
          )
        : handleRuntimeRunProgramUnderProfiler(
            context,
            { program_name: args.object_name, profiler_id: args.profiler_id },
            HANDLER_RUN,
          );
    case 'schedule': {
      const {
        action: _action,
        object_type: _type,
        object_name: _name,
        profiler_id: _profiler,
        background: _background,
        ...parameters
      } = args;
      return handleScheduleProfilerTraceOnce(context, parameters, HANDLER_RUN);
    }
    case 'unit_run':
      return handleStartUnitTestRun(context, {
        tests: args.tests,
        target: args.target,
        runner: args.runner,
        title: args.title,
        context: args.context,
        scope: args.scope,
        risk_level: args.risk_level,
        duration: args.duration,
      });
    case 'atc_run': {
      const objects = atcRunObjects(args.atc_objects ?? []);
      if (objects instanceof Error) throw objects;
      return compactAnswer(
        await ATC_RUN.call(context, {
          objects,
          check_variant: args.check_variant,
          max_findings: args.max_findings,
          wait: args.wait,
        }),
        'atc_run',
        false,
      );
    }
    default:
      throw new Error(`${HANDLER_RUN}: no action ${args.action}`);
  }
}

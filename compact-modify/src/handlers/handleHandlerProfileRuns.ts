import {
  HANDLER_PROFILE,
  type HandlerProfileArgs,
  handlerProfileDefinition,
  PROFILE_RUNS,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleRuntimeRunClassUnderProfiler,
  handleRuntimeRunProgramUnderProfiler,
  handleScheduleProfilerTraceOnce,
} from '@mcp-abap-adt/lib/handlers/write';

/**
 * `HandlerProfile`'s schedule and run (spec §7, §4.6: one ADT request per
 * call). The read-only half (`@mcp-abap-adt/compact-readonly-entries`)
 * states `list` and `view`; the compact sets join the two into one tool.
 */
export const TOOL_DEFINITION = {
  name: 'HandlerProfile',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerProfileDefinition(PROFILE_RUNS),
} as const;

/**
 * `schedule`: the one schedule request; the run that fulfils it takes the
 * profiler id it answers. `run`: the one run of a class or a program, under
 * the caller's `profiler_id` when given, plain without it; finding the
 * trace the run wrote is `list`'s.
 */
export async function handleHandlerProfileRuns(
  context: HandlerContext,
  args: HandlerProfileArgs,
) {
  if (args.action === 'schedule') {
    const { action: _action, ...parameters } = args;
    return handleScheduleProfilerTraceOnce(
      context,
      parameters,
      HANDLER_PROFILE,
    );
  }
  if (args.action !== 'run') {
    throw new Error(`${HANDLER_PROFILE}: the runs serve no ${args.action}`);
  }
  if (args.target_type === 'CLASS') {
    return handleRuntimeRunClassUnderProfiler(
      context,
      { class_name: args.class_name, profiler_id: args.profiler_id },
      HANDLER_PROFILE,
    );
  }
  return handleRuntimeRunProgramUnderProfiler(
    context,
    { program_name: args.program_name, profiler_id: args.profiler_id },
    HANDLER_PROFILE,
  );
}

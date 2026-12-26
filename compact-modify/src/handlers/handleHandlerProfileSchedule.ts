import {
  compactProfileScheduleSchema,
  PURPOSE_TEXTS,
  purpose,
  toolDescription,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleScheduleProfilerTraceOnce,
  type ScheduleProfilerTraceArgs,
} from '@mcp-abap-adt/lib/handlers/write';

export const TOOL_DEFINITION = {
  name: 'HandlerProfileSchedule',
  available_in: ['onprem', 'cloud'] as const,
  // Its action is the schedule: the purpose says so.
  description: toolDescription({
    purpose: purpose(PURPOSE_TEXTS.HandlerProfileSchedule),
  }),
  inputSchema: compactProfileScheduleSchema,
} as const;

/** The one schedule request; the run that fulfils it takes the profiler id it answers. */
export async function handleHandlerProfileSchedule(
  context: HandlerContext,
  args: ScheduleProfilerTraceArgs,
) {
  return handleScheduleProfilerTraceOnce(
    context,
    args ?? {},
    'HandlerProfileSchedule',
  );
}

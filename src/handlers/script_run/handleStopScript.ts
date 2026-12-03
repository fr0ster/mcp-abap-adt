import * as z from 'zod';
import { purpose, toolDescription } from '../../lib/description';
import { answerScriptStop } from '../../lib/scriptRuns/answers';
import type { HandlerContext } from '../interfaces';

/** StopScript's description parts; `[read-only]` added in the sets that change nothing. */
const STOP_SCRIPT_PARTS = {
  purpose: purpose(
    "Stops one of the caller's script runs by its handle, or discards a script run that has ended.",
  ),
} as const;

export const STOP_SCRIPT_SCHEMA = z.object({
  handle: z.string().describe('The handle a script run was started with.'),
});

/** StopScript in the sets that change the system. */
export const TOOL_DEFINITION = {
  name: 'StopScript',
  description: toolDescription(STOP_SCRIPT_PARTS),
  inputSchema: STOP_SCRIPT_SCHEMA,
} as const;

/** StopScript in the read-only sets. */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: toolDescription({ ...STOP_SCRIPT_PARTS, tag: 'read-only' }),
} as const;

export async function handleStopScript(
  context: HandlerContext,
  args: z.output<typeof STOP_SCRIPT_SCHEMA>,
) {
  return answerScriptStop(context, args.handle);
}

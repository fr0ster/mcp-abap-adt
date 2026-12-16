import * as z from 'zod';
import { purpose, toolDescription } from '../../lib/description';
import { answerScriptStop } from '../../lib/scriptRuns/answers';
import type { HandlerContext } from '../interfaces';

/**
 * StopScript's description: `[read-only]` in every set, as a background
 * run's discard — it ends the run and its sessions; it writes no object.
 */
const STOP_SCRIPT_PARTS = {
  tag: 'read-only',
  purpose: purpose(
    "Stops one of this session's script runs by its handle; a run that has already ended is answered with its state and already_ended, and stays readable.",
  ),
} as const;

export const STOP_SCRIPT_SCHEMA = z.object({
  handle: z.string().describe('The handle a script run was started with.'),
});

export const TOOL_DEFINITION = {
  name: 'StopScript',
  description: toolDescription(STOP_SCRIPT_PARTS),
  inputSchema: STOP_SCRIPT_SCHEMA,
} as const;

export async function handleStopScript(
  context: HandlerContext,
  args: z.output<typeof STOP_SCRIPT_SCHEMA>,
) {
  return answerScriptStop(context, args.handle);
}

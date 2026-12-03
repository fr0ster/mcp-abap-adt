import type * as z from 'zod';
import {
  STOP_SCRIPT_SCHEMA,
  TOOL_DEFINITION as StopScript,
  READ_ONLY_TOOL_DEFINITION as StopScriptReadOnly,
} from '../../../handlers/script_run/handleStopScript';
import { compactOf } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { answerScriptStop } from '../../scriptRuns/answers';

export const TOOL_DEFINITION = {
  name: 'HandlerScriptStop',
  description: compactOf(StopScript.description),
  inputSchema: STOP_SCRIPT_SCHEMA,
} as const;

/** HandlerScriptStop in the read-only compact set. */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: compactOf(StopScriptReadOnly.description),
} as const;

export async function handleHandlerScriptStop(
  context: HandlerContext,
  args: z.output<typeof STOP_SCRIPT_SCHEMA>,
) {
  return answerScriptStop(context, args.handle);
}

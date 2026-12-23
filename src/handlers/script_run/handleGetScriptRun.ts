import * as z from 'zod';
import {
  purpose,
  scriptLargeAnswer,
  scriptTaskNoRead,
  toolDescription,
} from '../../lib/description';
import { answerScriptGet } from '../../lib/scriptRuns/answers';
import type { HandlerContext } from '../interfaces';

export const GET_SCRIPT_RUN_SCHEMA = z.object({
  handle: z
    .string()
    .optional()
    .describe(
      "The handle a script run was started with; without it, this session's script runs are listed.",
    ),
});

export const TOOL_DEFINITION = {
  name: 'GetScriptRun',
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      "Reads one of this session's script runs by its handle, with its state and result, or lists this session's script runs.",
    ),
    notes: [scriptTaskNoRead, scriptLargeAnswer],
  }),
  inputSchema: GET_SCRIPT_RUN_SCHEMA,
} as const;

export async function handleGetScriptRun(
  context: HandlerContext,
  args: z.output<typeof GET_SCRIPT_RUN_SCHEMA>,
) {
  return answerScriptGet(context, args.handle);
}

import type * as z from 'zod';
import {
  GET_SCRIPT_RUN_SCHEMA,
  TOOL_DEFINITION as GetScriptRun,
} from '../../../handlers/script_run/handleGetScriptRun';
import { compactOf } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { answerScriptGet } from '../../scriptRuns/answers';

export const TOOL_DEFINITION = {
  name: 'HandlerScriptGet',
  description: compactOf(GetScriptRun.description),
  inputSchema: GET_SCRIPT_RUN_SCHEMA,
} as const;

export async function handleHandlerScriptGet(
  context: HandlerContext,
  args: z.output<typeof GET_SCRIPT_RUN_SCHEMA>,
) {
  return answerScriptGet(context, args.handle);
}

import type * as z from 'zod';
import { purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { answerScriptGet } from '../../scriptRuns/answers';

import { PURPOSE_TEXTS } from '../fieldTexts';
import { GET_SCRIPT_RUN_SCHEMA, SCRIPT_LARGE_ANSWER } from './ownTexts';

export const TOOL_DEFINITION = {
  name: 'HandlerScriptGet',
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(PURPOSE_TEXTS.HandlerScriptGet),
    notes: [SCRIPT_LARGE_ANSWER],
  }),
  inputSchema: GET_SCRIPT_RUN_SCHEMA,
} as const;

export async function handleHandlerScriptGet(
  context: HandlerContext,
  args: z.output<typeof GET_SCRIPT_RUN_SCHEMA>,
) {
  return answerScriptGet(context, args.handle);
}

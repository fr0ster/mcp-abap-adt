import type * as z from 'zod';
import { purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { answerScriptStop } from '../../scriptRuns/answers';

import { PURPOSE_TEXTS } from '../fieldTexts';
import { STOP_SCRIPT_SCHEMA } from './ownTexts';

export const TOOL_DEFINITION = {
  name: 'HandlerScriptStop',
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(PURPOSE_TEXTS.HandlerScriptStop),
  }),
  inputSchema: STOP_SCRIPT_SCHEMA,
} as const;

export async function handleHandlerScriptStop(
  context: HandlerContext,
  args: z.output<typeof STOP_SCRIPT_SCHEMA>,
) {
  return answerScriptStop(context, args.handle);
}

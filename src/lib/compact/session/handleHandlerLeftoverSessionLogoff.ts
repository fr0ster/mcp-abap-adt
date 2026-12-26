import * as z from 'zod';
import { purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { answerLeftoverLogoff } from '../../leftoverSessions/answers';

import { FIELD_TEXTS, PURPOSE_TEXTS } from '../fieldTexts';

export const TOOL_DEFINITION = {
  name: 'HandlerLeftoverSessionLogoff',
  description: toolDescription({
    purpose: purpose(PURPOSE_TEXTS.HandlerLeftoverSessionLogoff),
  }),
  inputSchema: z.object({
    handle: z
      .string()
      .describe(FIELD_TEXTS.HandlerLeftoverSessionLogoff.handle),
  }),
} as const;

export async function handleHandlerLeftoverSessionLogoff(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return answerLeftoverLogoff(context, args.handle);
}

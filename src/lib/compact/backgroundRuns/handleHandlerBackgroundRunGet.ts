import * as z from 'zod';
import { answerBackgroundGet } from '../../backgroundRuns/answers';
import { purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';

import { FIELD_TEXTS, PURPOSE_TEXTS } from '../fieldTexts';

export const TOOL_DEFINITION = {
  name: 'HandlerBackgroundRunGet',
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(PURPOSE_TEXTS.HandlerBackgroundRunGet),
  }),
  inputSchema: z.object({
    run_handle: z
      .string()
      .describe(FIELD_TEXTS.HandlerBackgroundRunGet.run_handle),
  }),
} as const;

export async function handleHandlerBackgroundRunGet(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return answerBackgroundGet(context, args.run_handle);
}

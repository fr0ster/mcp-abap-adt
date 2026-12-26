import * as z from 'zod';
import { answerBackgroundDiscard } from '../../backgroundRuns/answers';
import { purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';

import { FIELD_TEXTS, PURPOSE_TEXTS } from '../fieldTexts';

export const TOOL_DEFINITION = {
  name: 'HandlerBackgroundRunDiscard',
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(PURPOSE_TEXTS.HandlerBackgroundRunDiscard),
  }),
  inputSchema: z.object({
    run_handle: z
      .string()
      .describe(FIELD_TEXTS.HandlerBackgroundRunDiscard.run_handle),
  }),
} as const;

export async function handleHandlerBackgroundRunDiscard(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return answerBackgroundDiscard(context, args.run_handle);
}

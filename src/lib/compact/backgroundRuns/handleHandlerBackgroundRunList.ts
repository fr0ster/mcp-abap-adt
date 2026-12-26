import * as z from 'zod';
import { answerBackgroundList } from '../../backgroundRuns/answers';
import { purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';

import { PURPOSE_TEXTS } from '../fieldTexts';

export const TOOL_DEFINITION = {
  name: 'HandlerBackgroundRunList',
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(PURPOSE_TEXTS.HandlerBackgroundRunList),
  }),
  inputSchema: z.object({}),
} as const;

export async function handleHandlerBackgroundRunList(
  context: HandlerContext,
  _args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return answerBackgroundList(context);
}

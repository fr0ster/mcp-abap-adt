import * as z from 'zod';
import { ownNote, purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { answerLeftoverList } from '../../leftoverSessions/answers';

import { PURPOSE_TEXTS, SCRIPT_NOTE_TEXTS } from '../fieldTexts';

export const TOOL_DEFINITION = {
  name: 'HandlerLeftoverSessionList',
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(PURPOSE_TEXTS.HandlerLeftoverSessionList),
    notes: [ownNote(SCRIPT_NOTE_TEXTS.leftoverLogoffMark)],
  }),
  inputSchema: z.object({}),
} as const;

export async function handleHandlerLeftoverSessionList(
  context: HandlerContext,
  _args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  return answerLeftoverList(context);
}

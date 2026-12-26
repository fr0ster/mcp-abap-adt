import type * as z from 'zod';
import { purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { currentRequestSignal } from '../../requestSignal';
import { answerScriptsStarted } from '../../scriptRuns/answers';
import { PURPOSE_TEXTS } from '../fieldTexts';
import { RUN_SCRIPTS_SCHEMA, SCRIPT_RUN_NOTES } from './ownTexts';

const PARTS = {
  purpose: purpose(PURPOSE_TEXTS.HandlerScriptRuns),
  notes: SCRIPT_RUN_NOTES,
};

export const TOOL_DEFINITION = {
  name: 'HandlerScriptRuns',
  description: toolDescription(PARTS),
  inputSchema: RUN_SCRIPTS_SCHEMA,
} as const;

/** HandlerScriptRuns in the read-only compact set. */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: toolDescription({ ...PARTS, tag: 'read-only' }),
  // Its scripts reach only read tools: read-only on the ABAP system.
  readOnlyHint: true,
} as const;

/** The call's request signal: a cancelled call stops every script of it. */
export async function handleHandlerScriptRuns(
  context: HandlerContext,
  args: z.output<typeof RUN_SCRIPTS_SCHEMA>,
) {
  return answerScriptsStarted(
    context,
    args,
    currentRequestSignal() ?? new AbortController().signal,
  );
}

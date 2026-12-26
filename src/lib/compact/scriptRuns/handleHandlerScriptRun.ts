import type * as z from 'zod';
import { purpose, toolDescription } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { currentRequestSignal } from '../../requestSignal';
import { answerScriptStarted } from '../../scriptRuns/answers';
import { PURPOSE_TEXTS } from '../fieldTexts';
import { RUN_SCRIPT_SCHEMA, SCRIPT_RUN_NOTES } from './ownTexts';

const PARTS = {
  purpose: purpose(PURPOSE_TEXTS.HandlerScriptRun),
  notes: SCRIPT_RUN_NOTES,
};

export const TOOL_DEFINITION = {
  name: 'HandlerScriptRun',
  description: toolDescription(PARTS),
  inputSchema: RUN_SCRIPT_SCHEMA,
} as const;

/** HandlerScriptRun in the read-only compact set. */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: toolDescription({ ...PARTS, tag: 'read-only' }),
  // Its scripts reach only read tools: read-only on the ABAP system.
  readOnlyHint: true,
} as const;

/** The call's request signal: a cancelled waiting call stops the run it waits for. */
export async function handleHandlerScriptRun(
  context: HandlerContext,
  args: z.output<typeof RUN_SCRIPT_SCHEMA>,
) {
  return answerScriptStarted(
    context,
    args,
    currentRequestSignal() ?? new AbortController().signal,
  );
}

import type * as z from 'zod';
import {
  RUN_SCRIPTS_SCHEMA,
  TOOL_DEFINITION as RunScripts,
  READ_ONLY_TOOL_DEFINITION as RunScriptsReadOnly,
} from '../../../handlers/script_run/handleRunScripts';
import { compactOf } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { currentRequestSignal } from '../../requestSignal';
import { answerScriptsStarted } from '../../scriptRuns/answers';

export const TOOL_DEFINITION = {
  name: 'HandlerScriptRuns',
  description: compactOf(RunScripts.description),
  inputSchema: RUN_SCRIPTS_SCHEMA,
} as const;

/** HandlerScriptRuns in the read-only compact set. */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: compactOf(RunScriptsReadOnly.description),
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

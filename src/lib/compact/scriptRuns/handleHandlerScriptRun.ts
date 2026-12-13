import type * as z from 'zod';
import {
  RUN_SCRIPT_SCHEMA,
  TOOL_DEFINITION as RunScript,
  READ_ONLY_TOOL_DEFINITION as RunScriptReadOnly,
} from '../../../handlers/script_run/handleRunScript';
import { compactOf } from '../../description/index';
import type { HandlerContext } from '../../handlers/index';
import { currentRequestSignal } from '../../requestSignal';
import { answerScriptStarted } from '../../scriptRuns/answers';

export const TOOL_DEFINITION = {
  name: 'HandlerScriptRun',
  description: compactOf(RunScript.description),
  inputSchema: RUN_SCRIPT_SCHEMA,
} as const;

/** HandlerScriptRun in the read-only compact set. */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: compactOf(RunScriptReadOnly.description),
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

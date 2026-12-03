import * as z from 'zod';
import {
  purpose,
  scriptCallableTools,
  toolDescription,
} from '../../lib/description';
import { answerScriptStarted } from '../../lib/scriptRuns/answers';
import type { HandlerContext } from '../interfaces';

/** RunScript's description parts; `[read-only]` added in the sets that change nothing. */
const RUN_SCRIPT_PARTS = {
  purpose: purpose(
    "Runs a JavaScript program in which the session's tools are callable by name with arguments as each tool's schema states them, and gives the run's handle.",
  ),
  notes: [scriptCallableTools],
} as const;

export const RUN_SCRIPT_SCHEMA = z.object({
  script: z
    .string()
    .describe(
      "The program's body, run as an async function: mcp.call(name, args) calls a tool of this session and resolves to the tool's result; the value the body gives back with return is the run's result.",
    ),
});

/** RunScript in the sets that change the system. */
export const TOOL_DEFINITION = {
  name: 'RunScript',
  description: toolDescription(RUN_SCRIPT_PARTS),
  inputSchema: RUN_SCRIPT_SCHEMA,
} as const;

/** RunScript in the read-only sets: its program reaches only their read tools. */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: toolDescription({ ...RUN_SCRIPT_PARTS, tag: 'read-only' }),
} as const;

export async function handleRunScript(
  context: HandlerContext,
  args: z.output<typeof RUN_SCRIPT_SCHEMA>,
) {
  return answerScriptStarted(context, args.script, 'StopScript');
}

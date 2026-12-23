import * as z from 'zod';
import {
  purpose,
  scriptCallableTools,
  scriptLargeAnswer,
  scriptLongRun,
  scriptSavedRun,
  toolDescription,
} from '../../lib/description';
import { currentRequestSignal } from '../../lib/requestSignal';
import { answerScriptsStarted } from '../../lib/scriptRuns/answers';
import type { HandlerContext } from '../interfaces';
import {
  EXACTLY_ONE_SOURCE,
  exactlyOneSource,
  RUN_SCRIPT_SOURCE_FIELDS,
} from './handleRunScript';

/**
 * One item of `RunScripts`' `runs`: `RunScript`'s `script`, `script_uri`
 * and `args`, the same words, exactly one source — no `wait` (the call
 * answers once every script ended).
 */
export const RUN_SCRIPTS_ITEM_SCHEMA = z
  .object(RUN_SCRIPT_SOURCE_FIELDS)
  .refine(exactlyOneSource, EXACTLY_ONE_SOURCE);

/** An item as the handler receives it. */
export type RunScriptsItem = z.output<typeof RUN_SCRIPTS_ITEM_SCHEMA>;

export const RUN_SCRIPTS_SCHEMA = z.object({
  runs: z
    .array(RUN_SCRIPTS_ITEM_SCHEMA)
    .min(1)
    .describe(
      'The programs to run, at least one, each with script or script_uri and args; the result lists their runs in this order.',
    ),
});

/**
 * RunScripts' description parts: RunScript's notes; the call's bound note
 * and the calls' bound note are the server's, put on at registration.
 */
const RUN_SCRIPTS_PARTS = {
  purpose: purpose(
    'Runs several JavaScript programs in QuickJS in parallel, each with its own sessions of the MCP tools, until all have ended.',
  ),
  notes: [
    scriptCallableTools,
    scriptSavedRun,
    scriptLongRun,
    scriptLargeAnswer,
  ],
} as const;

/** RunScripts in the sets that change the system. */
export const TOOL_DEFINITION = {
  name: 'RunScripts',
  description: toolDescription(RUN_SCRIPTS_PARTS),
  inputSchema: RUN_SCRIPTS_SCHEMA,
} as const;

/** RunScripts in the read-only sets: its programs reach only their read tools. */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: toolDescription({ ...RUN_SCRIPTS_PARTS, tag: 'read-only' }),
  // Its scripts reach only read tools: read-only on the ABAP system.
  readOnlyHint: true,
} as const;

/** The call's request signal: a cancelled call stops every script of it. */
export async function handleRunScripts(
  context: HandlerContext,
  args: z.output<typeof RUN_SCRIPTS_SCHEMA>,
) {
  return answerScriptsStarted(
    context,
    args,
    currentRequestSignal() ?? new AbortController().signal,
  );
}

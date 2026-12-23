import * as z from 'zod';
import {
  purpose,
  scriptCallableTools,
  scriptLargeAnswer,
  scriptLongRun,
  scriptSavedRun,
  scriptTaskRoute,
  toolDescription,
} from '../../lib/description';
import { isStrictJsonObject } from '../../lib/json';
import { currentRequestSignal } from '../../lib/requestSignal';
import { answerScriptStarted } from '../../lib/scriptRuns/answers';
import type { HandlerContext } from '../interfaces';

/** RunScript's description parts; `[read-only]` added where a program reaches only reads. */
const RUN_SCRIPT_PARTS = {
  purpose: purpose(
    "Runs JavaScript in QuickJS with access to the session's MCP tools, including resource tools when available.",
  ),
  notes: [
    scriptCallableTools,
    scriptSavedRun,
    scriptLongRun,
    scriptLargeAnswer,
    scriptTaskRoute,
  ],
} as const;

/**
 * A script's source and its `args`, as `RunScript` takes them and each item
 * of `RunScripts` does: `script` or `script_uri` (exactly one,
 * `exactlyOneSource`), `args`.
 */
export const RUN_SCRIPT_SOURCE_FIELDS = {
  script: z
    .string()
    .describe(
      "The program's body, run as an async function: mcp.call(name, args) calls a tool of this session and resolves to the tool's result; the value the body gives back with return is the run's result.",
    )
    .optional(),
  script_uri: z
    .string()
    .min(1)
    .describe(
      "The uri WriteScript gave, or of another resource of kind script (WriteResource with kind script gives one, ListResources lists them), or another script URI the server's store reads. Supply either script or script_uri.",
    )
    .optional(),
  // Checked as it is by the JSON rule (`isStrictJsonObject`: plain
  // objects, finite numbers, no cycle) and listed as an open object: no
  // `$ref` in the tool's schema, and a member named `__proto__` kept.
  args: z
    .unknown()
    .refine(isStrictJsonObject, { message: 'args must be a JSON object' })
    .meta({ type: 'object', additionalProperties: true })
    .describe(
      'A JSON object the program reads as the global args, with either script or script_uri; absent, args is {}.',
    )
    .optional(),
} as const;

/** Whether exactly one of `script` and `script_uri` is given. */
export function exactlyOneSource({
  script,
  script_uri,
}: {
  script?: string | undefined;
  script_uri?: string | undefined;
}): boolean {
  return (script === undefined) !== (script_uri === undefined);
}

/** `exactlyOneSource`'s refusal. */
export const EXACTLY_ONE_SOURCE = {
  message: 'Supply exactly one of script and script_uri',
} as const;

export const RUN_SCRIPT_SCHEMA = z
  .object({
    ...RUN_SCRIPT_SOURCE_FIELDS,
    wait: z
      .boolean()
      .describe(
        "Absent or true: where the client asks for background tasks the call comes back as a task the client follows; otherwise the call waits and answers once the run ended, with the run as it ended (its state, result or error, calls and log), the client's per-tool time limit bounds that wait, and a call cut by it stops its run. false: the call answers as soon as the run started, with its handle; the run goes on, and its handle reads it.",
      )
      .optional(),
  })
  .refine(exactlyOneSource, EXACTLY_ONE_SOURCE);

/** RunScript in the sets that change the system. */
export const TOOL_DEFINITION = {
  name: 'RunScript',
  description: toolDescription(RUN_SCRIPT_PARTS),
  inputSchema: RUN_SCRIPT_SCHEMA,
} as const;

/** RunScript where its program reaches only read tools (an exporter's reads; no set of ours: `ro` runs code). */
export const READ_ONLY_TOOL_DEFINITION = {
  ...TOOL_DEFINITION,
  description: toolDescription({ ...RUN_SCRIPT_PARTS, tag: 'read-only' }),
  // Its scripts reach only read tools: read-only on the ABAP system.
  readOnlyHint: true,
} as const;

/** The call's request signal: a cancelled waiting call stops the run it waits for. */
export async function handleRunScript(
  context: HandlerContext,
  args: z.output<typeof RUN_SCRIPT_SCHEMA>,
) {
  return answerScriptStarted(
    context,
    args,
    currentRequestSignal() ?? new AbortController().signal,
  );
}

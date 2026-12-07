import * as z from 'zod';
import {
  purpose,
  scriptCallableTools,
  toolDescription,
} from '../../lib/description';
import { isJsonObject, type JsonObject, jsonOf } from '../../lib/json';
import { answerScriptStarted } from '../../lib/scriptRuns/answers';
import type { HandlerContext } from '../interfaces';

/** RunScript's description parts; `[read-only]` added in the sets that change nothing. */
const RUN_SCRIPT_PARTS = {
  purpose: purpose(
    "Runs JavaScript in QuickJS with access to the session's MCP tools, including resource tools when available.",
  ),
  notes: [scriptCallableTools],
} as const;

export const RUN_SCRIPT_SCHEMA = z
  .object({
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
        'The URI of a resource of kind script. Supply either script or script_uri.',
      )
      .optional(),
    // Checked by the JSON rule (`jsonOf`) and listed as an open object: no
    // `$ref` in the tool's schema, and a member named `__proto__` kept.
    args: z
      .unknown()
      .refine(isArgsObject, { message: 'args must be a JSON object' })
      .meta({ type: 'object', additionalProperties: true })
      .describe(
        'A JSON object the program reads as the global args, with either script or script_uri; absent, args is {}.',
      )
      .optional(),
  })
  .refine(
    ({ script, script_uri }) =>
      (script === undefined) !== (script_uri === undefined),
    {
      message: 'Supply exactly one of script and script_uri',
    },
  );

/** Whether `value` is a JSON object, every member a JSON value ({@link jsonOf}). */
function isArgsObject(value: unknown): value is JsonObject {
  const json = jsonOf(value);
  return json !== undefined && isJsonObject(json);
}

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
  return answerScriptStarted(context, args);
}

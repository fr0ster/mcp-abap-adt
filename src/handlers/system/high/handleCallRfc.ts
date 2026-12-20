import { authError, OK } from '@mcp-abap-adt/auth-errors';
import {
  type IRfcConversation,
  rfcConversationFrom,
} from '@mcp-abap-adt/connection';
import * as z from 'zod';
import { siblingRecordOf } from '../../../lib/connectionFactory';
import { purpose, toolDescription } from '../../../lib/description';
import { isStrictJsonObject } from '../../../lib/json';
import {
  currentRequestSignal,
  throwIfRequestAborted,
} from '../../../lib/requestSignal';
import type { ToolResultLike } from '../../../lib/toolResult';
import type { HandlerContext } from '../../interfaces';

export const TOOL_DEFINITION = {
  name: 'CallRfc',
  description: toolDescription({
    purpose: purpose(
      'Calls an operator-allowed remote-enabled SAP function module on the active RFC destination.',
    ),
  }),
  available_in: ['onprem'] as const,
  inputSchema: z.strictObject({
    function_module: z
      .string()
      .trim()
      .toUpperCase()
      .min(1)
      .max(30)
      .refine(
        (name) =>
          [...name].every((char) =>
            'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_/'.includes(char),
          ),
        {
          message: 'Use an exact function module name',
        },
      )
      .describe('Exact RFC-enabled function module name.'),
    parameters: z
      .unknown()
      .refine(isStrictJsonObject, {
        message: 'parameters must be a JSON object',
      })
      .meta({ type: 'object', additionalProperties: true })
      .describe(
        'Named importing, changing and table parameters of the function module.',
      ),
  }),
} as const;

function refusal(error: string, message: string): ToolResultLike {
  return {
    isError: true,
    content: [{ type: 'json', json: { error, message } }],
  };
}

export async function handleCallRfc(
  context: HandlerContext,
  { function_module, parameters }: z.output<typeof TOOL_DEFINITION.inputSchema>,
): Promise<ToolResultLike> {
  const allowed = process.env.MCP_RFC_ALLOWED_FUNCTIONS?.split(',').some(
    (name) => name.trim().toUpperCase() === function_module,
  );
  if (!allowed) {
    return refusal(
      'native_rfc_function_denied',
      'The function module is outside MCP_RFC_ALLOWED_FUNCTIONS.',
    );
  }
  const record = siblingRecordOf(context.connection);
  if (record?.settings.connectionType !== 'rfc') {
    return refusal(
      'native_rfc_required',
      'Select an RFC destination for this MCP connection.',
    );
  }
  if (!isStrictJsonObject(parameters))
    return refusal(
      'native_rfc_parameters_invalid',
      'Expected JSON parameters.',
    );

  const signal = currentRequestSignal();
  if (signal) throwIfRequestAborted(signal);

  // The active connection has already prepared this broker credential. Keep the
  // native conversation separate from the ADT session and any locks it holds.
  const logon: Record<string, string> = {};
  let stage = 'logon';
  let conversation: IRfcConversation | undefined;
  try {
    const outcome = await record.credential.provider.establish({
      tlsMaterial: () => ({
        ok: false,
        refusal: authError['logon-target']({
          wire: 'rfc',
          refused: 'tls-material',
        }),
      }),
      logonParameters: (parameters) => {
        Object.assign(logon, parameters);
        return OK;
      },
    });
    if (!outcome.ok || Object.keys(logon).length === 0) {
      return refusal(
        'native_rfc_logon_refused',
        'The active destination credential did not supply RFC logon parameters.',
      );
    }

    if (signal?.aborted)
      return refusal(
        'native_rfc_cancelled',
        'The request ended before RFC logon.',
      );
    conversation = rfcConversationFrom(record.settings)(logon);
    await conversation.open();
    if (signal?.aborted)
      return refusal(
        'native_rfc_cancelled',
        'The request ended before the function module was called.',
      );

    stage = function_module;
    const result = await conversation.call(function_module, parameters);
    if (!isStrictJsonObject(result)) {
      return refusal(
        'native_rfc_reply_invalid',
        'This RFC result cannot be represented as JSON.',
      );
    }
    return { content: [{ type: 'json', json: result }] };
  } catch {
    return refusal('native_rfc_call_failed', `Native RFC failed at ${stage}.`);
  } finally {
    if (conversation?.alive) {
      await conversation
        .close()
        .catch(() =>
          context.logger?.warn('Native RFC conversation could not be closed.'),
        );
    }
  }
}

import * as z from 'zod';
import { deleteTool } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { DETAIL_SHAPE, detailOf } from '../../../lib/strategies/detail';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { withLock } from '../../../lib/strategies/withLock';
import {
  answeredOwnWrite,
  checkVariantClient,
  deleteVariant,
} from '../checkVariantWrites';

/**
 * The deletion of a check variant of one's own: read, then refused, or
 * locked, deleted and unlocked. SAP lists no deletion check for a variant.
 */
export const TOOL_DEFINITION = {
  name: 'DeleteCheckVariant',
  available_in: ['onprem'] as const,
  description: deleteTool({
    object: 'an ATC check variant of your own',
    transported: true,
  }),
  inputSchema: z.object({
    check_variant_name: requiredText(
      'check_variant_name is required.',
    ).describe('Check variant name.'),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable objects.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type DeleteCheckVariantArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleDeleteCheckVariant(
  context: HandlerContext,
  args: DeleteCheckVariantArgs,
) {
  const name = args.check_variant_name.trim().toUpperCase();
  return answeredOwnWrite(
    context,
    { tool: 'DeleteCheckVariant', detail: detailOf(args) },
    name,
    () => {
      const variant = checkVariantClient(context);
      return withLock(
        () =>
          variant.lock({ checkVariantName: name }, { analyse: analyseLock }),
        (lockHandle) =>
          deleteVariant(
            context,
            { name, transportRequest: args.transport_request },
            lockHandle,
          ),
        (lockHandle) =>
          variant.unlock({ checkVariantName: name }, lockHandle, {
            analyse: analyseException,
          }),
        { type: 'CHECK_VARIANT', name },
      );
    },
  );
}

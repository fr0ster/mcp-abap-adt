import * as z from 'zod';
import { updateTool } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseException } from '../../../lib/readings';
import { DETAIL_SHAPE, detailOf } from '../../../lib/strategies/detail';
import { analyseLock } from '../../../lib/strategies/lockAnswer';
import { withLock } from '../../../lib/strategies/withLock';
import { return_error } from '../../../lib/utils';
import {
  CHECK_VARIANT_TEXTS,
  CHECKS_FIELD,
  checkVariantChanges,
  REMOVE_CHECKS_FIELD,
} from '../checkVariantFields';
import {
  answeredOwnWrite,
  changedDocument,
  checkVariantClient,
  writeDocument,
} from '../checkVariantWrites';

/**
 * The description and the checks of a check variant of one's own, merged:
 * a check the call does not name stays as it is. Read, then refused or
 * changed, then locked, written and unlocked — a refusal locks nothing.
 */
export const TOOL_DEFINITION = {
  name: 'UpdateCheckVariant',
  available_in: ['onprem'] as const,
  description: updateTool({
    object:
      'the description and the checks of an ATC check variant of your own',
    how: ', keeping those unnamed; inactive until activated',
    transported: true,
  }),
  inputSchema: z.object({
    check_variant_name: requiredText(
      'check_variant_name is required.',
    ).describe('Check variant name.'),
    description: z.string().optional().describe('New description.'),
    checks: CHECKS_FIELD.optional().describe(CHECK_VARIANT_TEXTS.checks),
    remove_checks: REMOVE_CHECKS_FIELD.optional().describe(
      CHECK_VARIANT_TEXTS.remove_checks,
    ),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable objects.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type UpdateCheckVariantArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleUpdateCheckVariant(
  context: HandlerContext,
  args: UpdateCheckVariantArgs,
) {
  const changes = checkVariantChanges(args);
  if (changes instanceof Error) return return_error(changes);
  const name = args.check_variant_name.trim().toUpperCase();
  return answeredOwnWrite(
    context,
    { tool: 'UpdateCheckVariant', detail: detailOf(args) },
    name,
    async (own) => {
      const changed = await changedDocument(context, own, changes);
      if (!changed.ok) return changed;
      const variant = checkVariantClient(context);
      return withLock(
        () =>
          variant.lock({ checkVariantName: name }, { analyse: analyseLock }),
        (lockHandle) =>
          writeDocument(
            context,
            { name, transportRequest: args.transport_request },
            changed.getResult().value,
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

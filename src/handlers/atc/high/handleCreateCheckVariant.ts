import * as z from 'zod';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createTool } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import { createArguments } from '../../../lib/handlers/createArguments';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { MASTER_LANGUAGE_DESCRIPTION } from '../../../lib/masterLanguage';
import { analyseException } from '../../../lib/readings';
import { DETAIL_SHAPE, detailOf } from '../../../lib/strategies/detail';
import { project, terseWrite } from '../../../lib/strategies/projections';
import { atStep } from '../../../lib/strategies/step';
import { validateTransportRequest } from '../../../utils/transportValidation.js';
import { checkVariantClient } from '../checkVariantWrites';

/**
 * A new ATC check variant (`CHKV/TYP`), on premise: inactive and holding no
 * check, which its update sets. The name is validated first: SAP answers
 * `400` for one a repository or a classic (Code Inspector) variant has
 * (measured on premise, 2026-12-30), and nothing is created then — an
 * existing variant is never written over.
 */
export const TOOL_DEFINITION = {
  name: 'CreateCheckVariant',
  available_in: ['onprem'] as const,
  description: createTool({
    object: 'an ATC check variant of your own',
    how: ', inactive and empty: its checks are set by an update',
    transported: true,
  }),
  inputSchema: createArguments('CreateCheckVariant', {
    check_variant_name: requiredText(
      'check_variant_name is required.',
    ).describe('Check variant name, up to 30 characters.'),
    package_name: requiredText('package_name is required.').describe(
      'Package name.',
    ),
    description: requiredText('description is required.').describe(
      'Check variant description.',
    ),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable packages.',
      ),
    master_language: z
      .string()
      .optional()
      .describe(MASTER_LANGUAGE_DESCRIPTION),
    ...DETAIL_SHAPE,
  }),
} as const;

type CreateCheckVariantArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCreateCheckVariant(
  context: HandlerContext,
  args: CreateCheckVariantArgs,
) {
  validateTransportRequest(args.package_name, args.transport_request);
  const checkVariantName = args.check_variant_name.trim().toUpperCase();
  const { package_name: packageName, description } = args;
  const detail = detailOf(args);
  return answer(
    { tool: 'CreateCheckVariant', detail },
    async () => {
      const variant = checkVariantClient(context);
      const free = await atStep('validate', () =>
        variant.validate(
          { checkVariantName, packageName, description },
          { analyse: analyseException },
        ),
      )();
      if (!free.ok) return free;
      return atStep('create', () =>
        withAdtHeaders(context, 'checkVariant.create', (headers) =>
          variant.create(
            {
              checkVariantName,
              packageName,
              description,
              transportRequest: args.transport_request,
              masterLanguage: args.master_language,
            },
            { headers, analyse: analyseException },
          ),
        ),
      )();
    },
    project(detail, terseWrite),
  );
}

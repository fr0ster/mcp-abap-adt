import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateServiceBinding Handler - Activate ABAP Service Binding
 *
 * Uses AdtClient.getServiceBinding().activate from @mcp-abap-adt/adt-clients 19.
 *
 * `getServiceBinding()` is `AdtServiceBinding`, declared over `serviceDocuments`
 * (the same result-set shape `AdtService` — the OData-publication subclass —
 * shares), and its `activate(config, options)` reads `config.bindingName`.
 */

import { buildObjectUri, serviceDocuments } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { activateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import { projectActivation } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'ActivateServiceBindingLow',
  available_in: ['onprem', 'cloud'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'an OData service binding',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    name: z.string().describe('Service binding name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type ActivateServiceBindingArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleActivateServiceBinding(
  context: HandlerContext,
  args: ActivateServiceBindingArgs,
) {
  const { connection, logger } = context;
  const { name } = args;

  if (!name) {
    return return_error(new Error('name is required'));
  }

  const bindingName = name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateServiceBindingLow', detail },
    () =>
      withAdtHeaders(context, 'serviceBinding.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(bindingName, 'SRVB/SVB')],
          (analyse) =>
            createAdtClient(connection, logger)
              .getServiceBinding(resultsFor(serviceDocuments))
              .activate({ bindingName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}

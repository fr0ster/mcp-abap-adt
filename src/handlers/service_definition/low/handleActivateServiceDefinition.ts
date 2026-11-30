import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateServiceDefinition Handler - Activate ABAP Service Definition
 *
 * Uses AdtClient.getServiceDefinition().activate from @mcp-abap-adt/adt-clients 19.
 */

import {
  buildObjectUri,
  serviceDefinitionDocuments,
} from '@mcp-abap-adt/adt-clients';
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
  name: 'ActivateServiceDefinitionLow',
  available_in: ['onprem', 'cloud'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'a service definition',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    name: z.string().describe('Service definition name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type ActivateServiceDefinitionArgs = z.output<
  typeof TOOL_DEFINITION.inputSchema
>;

export async function handleActivateServiceDefinition(
  context: HandlerContext,
  args: ActivateServiceDefinitionArgs,
) {
  const { connection, logger } = context;
  const { name } = args;

  if (!name) {
    return return_error(new Error('name is required'));
  }

  const serviceDefinitionName = name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateServiceDefinitionLow', detail },
    () =>
      withAdtHeaders(context, 'serviceDefinition.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(serviceDefinitionName, 'SRVD/SRV')],
          (analyse) =>
            createAdtClient(connection, logger)
              .getServiceDefinition(resultsFor(serviceDefinitionDocuments))
              .activate({ serviceDefinitionName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}

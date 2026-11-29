import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateBehaviorDefinition Handler - Activate ABAP Behavior Definition
 *
 * Uses AdtClient.getBehaviorDefinition().activate from @mcp-abap-adt/adt-clients 19.
 */

import {
  behaviorDefinitionDocuments,
  buildObjectUri,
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
  name: 'ActivateBehaviorDefinitionLow',
  available_in: ['onprem', 'cloud'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'a RAP behavior definition',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    name: z.string().describe('Behavior definition name (root entity).'),
    ...DETAIL_SHAPE,
  }),
} as const;

type ActivateBehaviorDefinitionArgs = z.output<
  typeof TOOL_DEFINITION.inputSchema
>;

export async function handleActivateBehaviorDefinition(
  context: HandlerContext,
  args: ActivateBehaviorDefinitionArgs,
) {
  const { connection, logger } = context;
  const { name } = args;

  if (!name) {
    return return_error(new Error('name is required'));
  }

  const bdefName = name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateBehaviorDefinitionLow', detail },
    () =>
      withAdtHeaders(context, 'behaviorDefinition.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(bdefName, 'BDEF/BDO')],
          (analyse) =>
            createAdtClient(connection, logger)
              .getBehaviorDefinition(resultsFor(behaviorDefinitionDocuments))
              .activate({ name: bdefName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}

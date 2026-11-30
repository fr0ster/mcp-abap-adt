import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateTypeGroupLow Handler - Activate an ABAP Type Group
 *
 * As `ActivateIncludeLow`: one stateless activation POST (measured on
 * S/4HANA 2025, 2026-11-09: `activationExecuted="true"`). On premise only. The
 * client is the on-premise one, so a connection declared otherwise is refused
 * `variant_not_served` before anything is sent. Registered as
 * `ActivateTypeGroup`.
 */

import { buildObjectUri, typeGroupDocuments } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createOnPremAdtClient } from '../../../lib/clients';
import { activateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import { projectActivation } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'ActivateTypeGroupLow',
  available_in: ['onprem'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'an ABAP type group',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    type_group_name: z.string().describe('Type group name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

/** What the caller sent: arguments from outside the type system, so a
 * required one may be absent and is refused below. */
type ActivateTypeGroupArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleActivateTypeGroup(
  context: HandlerContext,
  args: ActivateTypeGroupArgs,
) {
  const { connection, logger } = context;

  if (!args.type_group_name) {
    return return_error(new Error('type_group_name is required'));
  }

  const typeGroupName = args.type_group_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateTypeGroupLow', detail },
    () =>
      withAdtHeaders(context, 'typeGroup.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(typeGroupName, 'TYPE/DG')],
          (analyse) =>
            createOnPremAdtClient(connection, logger)
              .getTypeGroup(resultsFor(typeGroupDocuments))
              .activate({ typeGroupName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}

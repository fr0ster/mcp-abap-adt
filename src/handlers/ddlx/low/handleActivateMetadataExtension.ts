import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateMetadataExtensionLow Handler - Activate ABAP Metadata Extension
 *
 * Uses AdtClient.getMetadataExtension().activate from @mcp-abap-adt/adt-clients 19.
 */

import {
  buildObjectUri,
  metadataExtensionDocuments,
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
  name: 'ActivateMetadataExtensionLow',
  available_in: ['onprem', 'cloud'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'a CDS metadata extension',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    name: z.string().describe('Metadata Extension name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type ActivateMetadataExtensionArgs = z.output<
  typeof TOOL_DEFINITION.inputSchema
>;

export async function handleActivateMetadataExtension(
  context: HandlerContext,
  args: ActivateMetadataExtensionArgs,
) {
  const { connection, logger } = context;
  const { name } = args;

  if (!name) {
    return return_error(new Error('name is required'));
  }

  const ddlxName = name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateMetadataExtensionLow', detail },
    () =>
      withAdtHeaders(context, 'metadataExtension.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(ddlxName, 'DDLX/EX')],
          (analyse) =>
            createAdtClient(connection, logger)
              .getMetadataExtension(resultsFor(metadataExtensionDocuments))
              .activate({ name: ddlxName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}

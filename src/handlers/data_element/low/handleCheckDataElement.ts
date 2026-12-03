import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckDataElement Handler - Syntax check for ABAP Data Element
 *
 * Uses AdtClient.getDataElement().check from @mcp-abap-adt/adt-clients 19.
 */

import { dataElementDocuments } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { checkTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseCheckTool } from '../../../lib/strategies/checkRun';
import { detailOf } from '../../../lib/strategies/detail';
import { project, terseCheck } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'CheckDataElementLow',
  available_in: ['onprem', 'cloud'] as const,
  description: checkTool({ tag: 'low-level', object: 'an ABAP data element' }),
  inputSchema: z.object({
    data_element_name: z.string().describe('DataElement name.'),
    version: z
      .enum(['active', 'inactive'])
      .optional()
      .describe(
        'Which version to check. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type CheckDataElementArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCheckDataElement(
  context: HandlerContext,
  args: CheckDataElementArgs,
) {
  const { connection, logger } = context;
  const { data_element_name } = args;

  if (!data_element_name) {
    return return_error(new Error('data_element_name is required'));
  }

  const dataElementName = data_element_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'CheckDataElementLow', detail },
    () =>
      withAdtHeaders(context, 'dataElement.check', (headers) =>
        createAdtClient(connection, logger)
          .getDataElement(resultsFor(dataElementDocuments))
          .check(
            { dataElementName },
            args.version === 'inactive' ? 'inactive' : 'active',
            {
              headers,
              analyse: analyseCheckTool,
            },
          ),
      ),
    project(detail, terseCheck),
  );
}

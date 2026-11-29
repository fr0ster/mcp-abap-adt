import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateDataElement Handler - Activate ABAP Data Element
 *
 * Uses AdtClient.getDataElement().activate from @mcp-abap-adt/adt-clients 19.
 */

import {
  buildObjectUri,
  dataElementDocuments,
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
  name: 'ActivateDataElementLow',
  available_in: ['onprem', 'cloud'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'an ABAP data element',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    data_element_name: z.string().describe('Data element name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type ActivateDataElementArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleActivateDataElement(
  context: HandlerContext,
  args: ActivateDataElementArgs,
) {
  const { connection, logger } = context;
  const { data_element_name } = args;

  if (!data_element_name) {
    return return_error(new Error('data_element_name is required'));
  }

  const dataElementName = data_element_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateDataElementLow', detail },
    () =>
      withAdtHeaders(context, 'dataElement.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(dataElementName, 'DTEL/DE')],
          (analyse) =>
            createAdtClient(connection, logger)
              .getDataElement(resultsFor(dataElementDocuments))
              .activate({ dataElementName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}

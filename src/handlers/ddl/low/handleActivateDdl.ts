import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateDdlLow Handler - Activate ABAP DDL Source (CDS View)
 *
 * Uses AdtClient.getDdl().activate from @mcp-abap-adt/adt-clients 19.
 */

import { buildObjectUri, ddlDocuments } from '@mcp-abap-adt/adt-clients';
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
  name: 'ActivateDdlLow',
  available_in: ['onprem', 'cloud'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'a CDS view',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    ddl_name: z.string().describe('DDL source name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type ActivateDdlArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleActivateDdl(
  context: HandlerContext,
  args: ActivateDdlArgs,
) {
  const { connection, logger } = context;
  const { ddl_name } = args;

  if (!ddl_name) {
    return return_error(new Error('ddl_name is required'));
  }

  const ddlName = ddl_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateDdlLow', detail },
    () =>
      withAdtHeaders(context, 'ddl.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(ddlName, 'DDLS/DF')],
          (analyse) =>
            createAdtClient(connection, logger)
              .getDdl(resultsFor(ddlDocuments))
              .activate({ ddlName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}

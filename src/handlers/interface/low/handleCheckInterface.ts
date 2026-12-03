import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckInterface Handler - Syntax check for ABAP Interface
 *
 * Uses AdtClient.getInterface().check from @mcp-abap-adt/adt-clients 19.
 */

import { interfaceDocuments } from '@mcp-abap-adt/adt-clients';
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
  name: 'CheckInterfaceLow',
  available_in: ['onprem', 'cloud'] as const,
  description: checkTool({ tag: 'low-level', object: 'an ABAP interface' }),
  inputSchema: z.object({
    interface_name: z.string().describe('Interface name.'),
    version: z
      .enum(['active', 'inactive'])
      .optional()
      .describe(
        'Which version to check — it goes into the checkrun body as chkrun:version, as ADT sends it. Without `version` the active version is checked; pass `inactive` for the unsaved one right after a write.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type CheckInterfaceArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCheckInterface(
  context: HandlerContext,
  args: CheckInterfaceArgs,
) {
  const { connection, logger } = context;
  const { interface_name } = args;

  if (!interface_name) {
    return return_error(new Error('interface_name is required'));
  }

  const interfaceName = interface_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'CheckInterfaceLow', detail },
    () =>
      withAdtHeaders(context, 'interface.check', (headers) =>
        createAdtClient(connection, logger)
          .getInterface(resultsFor(interfaceDocuments))
          .check(
            { interfaceName },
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

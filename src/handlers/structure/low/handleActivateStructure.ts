import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateStructureLow Handler - Activate ABAP Structure
 *
 * Uses AdtClient.getStructure().activate from @mcp-abap-adt/adt-clients 19.
 */

import { buildObjectUri, structureDocuments } from '@mcp-abap-adt/adt-clients';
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
  name: 'ActivateStructureLow',
  available_in: ['onprem', 'cloud'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'an ABAP structure',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    structure_name: z.string().describe('Structure name.'),
    ...DETAIL_SHAPE,
  }),
} as const;

type ActivateStructureArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleActivateStructure(
  context: HandlerContext,
  args: ActivateStructureArgs,
) {
  const { connection, logger } = context;
  const { structure_name } = args;

  if (!structure_name) {
    return return_error(new Error('structure_name is required'));
  }

  const structureName = structure_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateStructureLow', detail },
    () =>
      withAdtHeaders(context, 'structure.activate', (headers) =>
        judgedActivation(
          context,
          [buildObjectUri(structureName, 'TABL/DS')],
          (analyse) =>
            createAdtClient(connection, logger)
              .getStructure(resultsFor(structureDocuments))
              .activate({ structureName }, { headers, analyse }),
        ),
      ),
    projectActivation(detail),
  );
}

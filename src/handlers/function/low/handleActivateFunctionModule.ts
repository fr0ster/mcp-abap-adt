import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * ActivateFunctionModuleLow Handler - Activate ABAP Function Module
 *
 * Uses AdtClient.getFunctionModule().activate from @mcp-abap-adt/adt-clients 19.
 */

import {
  buildObjectUri,
  functionModuleDocuments,
} from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer, answerFailure } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { activateTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { judgedActivation } from '../../../lib/strategies/activationJudged';
import { detailOf } from '../../../lib/strategies/detail';
import {
  inCheckedGroup,
  withFunctionGroupName,
} from '../../../lib/strategies/functionModuleGroup';
import { projectActivation } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'ActivateFunctionModuleLow',
  available_in: ['onprem', 'cloud'] as const,
  description: activateTool({
    tag: 'low-level',
    object: 'an ABAP function module of a function group',
    how: ', so its inactive version is in force',
  }),
  inputSchema: z.object({
    function_module_name: z.string().describe('Function module name.'),
    function_group_name: z
      .string()
      .optional()
      .describe(
        'Function group name. Optional: without it, the group the repository search names.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type ActivateFunctionModuleArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleActivateFunctionModule(
  context: HandlerContext,
  given: ActivateFunctionModuleArgs,
) {
  // Without a group, the one SAP's repository search names (one search).
  const grouped = await withFunctionGroupName(
    context,
    given,
    given.function_module_name,
  );
  if (!grouped.ok) return answerFailure(grouped.getError());
  const args = grouped.getResult().value;
  const { connection, logger } = context;
  const { function_module_name, function_group_name } = args;

  if (!function_module_name) {
    return return_error(new Error('function_module_name is required'));
  }
  if (!function_group_name) {
    return return_error(new Error('function_group_name is required'));
  }

  const functionModuleName = function_module_name.toUpperCase();
  const functionGroupName = function_group_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'ActivateFunctionModuleLow', detail },
    () =>
      inCheckedGroup(context, functionGroupName, functionModuleName, () =>
        withAdtHeaders(context, 'functionModule.activate', (headers) =>
          judgedActivation(
            context,
            [buildObjectUri(functionModuleName, 'FUGR/FF', functionGroupName)],
            (analyse) =>
              createAdtClient(connection, logger)
                .getFunctionModule(resultsFor(functionModuleDocuments))
                .activate(
                  { functionModuleName, functionGroupName },
                  { headers, analyse },
                ),
          ),
        ),
      ),
    projectActivation(detail),
  );
}

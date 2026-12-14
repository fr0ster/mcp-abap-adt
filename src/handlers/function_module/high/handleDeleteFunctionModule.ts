import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * DeleteFunctionModule Handler - Delete ABAP FunctionModule via ADT deletion
 * API
 *
 * Uses AdtClient.getFunctionModule().delete from
 * @mcp-abap-adt/adt-clients 19. See `handleDeleteDomain.ts` for the shape and
 * the masking this follows: a refusal answers 200, `analyseDeletion` reads
 * it rather than the status, and no lock is taken because a held lock is
 * what makes ADT refuse.
 */

import { functionModuleDocuments } from '@mcp-abap-adt/adt-clients';
import { answer, answerFailure } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { deleteTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { deleteIfDeletable } from '../../../lib/strategies/checkedDeletion';
import { detailOf } from '../../../lib/strategies/detail';
import {
  inCheckedGroup,
  withFunctionGroupName,
} from '../../../lib/strategies/functionModuleGroup';
import { project, terseDeletion } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'DeleteFunctionModule',
  available_in: ['onprem', 'cloud'] as const,
  description: deleteTool({
    object: 'an ABAP function module',
    transported: true,
  }),
  inputSchema: z.object({
    function_module_name: z.string().describe('FunctionModule name.'),
    function_group_name: z
      .string()
      .optional()
      .describe(
        'FunctionGroup name containing the function module. Optional: without it, the group the repository search names.',
      ),
    transport_request: z
      .string()
      .optional()
      .describe(
        'Transport request number, not a task. Required for transportable objects. Optional for local objects.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type DeleteFunctionModuleArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleDeleteFunctionModule(
  context: HandlerContext,
  given: DeleteFunctionModuleArgs,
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
  const { function_module_name, function_group_name, transport_request } = args;

  if (!function_module_name || !function_group_name) {
    return return_error(
      new Error('function_module_name and function_group_name are required'),
    );
  }

  const functionModuleName = function_module_name.toUpperCase();
  const functionGroupName = function_group_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'DeleteFunctionModule', detail },
    () =>
      inCheckedGroup(context, functionGroupName, functionModuleName, () =>
        deleteIfDeletable(
          context,
          'functionModule',
          createAdtClient(connection, logger).getFunctionModule(
            resultsFor(functionModuleDocuments),
          ),
          {
            functionModuleName,
            functionGroupName,
            transportRequest: transport_request,
          },
        ),
      ),
    project(detail, terseDeletion),
  );
}

import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckFunctionModuleLow Handler - Syntax check for ABAP Function Module
 *
 * Uses AdtClient.getFunctionModule().check from @mcp-abap-adt/adt-clients 19.
 *
 * `version` defaults to `'active'` when omitted — the pre-migration default,
 * kept rather than switched to the shipped member's own inactive default (see
 * `CheckClassLow`, which keeps the same 'active' default for the same
 * reason). The shipped `checkFunctionModule(connection, group, module,
 * version, undefined, contentTypes)` hardcodes its source argument to
 * `undefined`, so no source is ever forwarded, matching the pre-migration
 * tool schema (which has no `source_code` parameter). Verified against
 * `AdtFunctionModule.js`.
 */

import { functionModuleDocuments } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer, answerFailure } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { checkTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseCheckTool } from '../../../lib/strategies/checkRun';
import { detailOf } from '../../../lib/strategies/detail';
import {
  inCheckedGroup,
  withFunctionGroupName,
} from '../../../lib/strategies/functionModuleGroup';
import { project, terseCheck } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'CheckFunctionModuleLow',
  available_in: ['onprem', 'cloud'] as const,
  description: checkTool({
    tag: 'low-level',
    object: 'an ABAP function module of a function group',
  }),
  inputSchema: z.object({
    function_group_name: z
      .string()
      .optional()
      .describe(
        'Function group name. Optional: without it, the group the repository search names.',
      ),
    function_module_name: z.string().describe('Function module name'),
    version: z
      .enum(['active', 'inactive'])
      .optional()
      .describe(
        "Version to check: 'active' (last activated) or 'inactive' (current unsaved). Default: active",
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type CheckFunctionModuleArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCheckFunctionModule(
  context: HandlerContext,
  given: CheckFunctionModuleArgs,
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
  const { function_group_name, function_module_name, version } = args;

  if (!function_group_name || !function_module_name) {
    return return_error(
      new Error('function_group_name and function_module_name are required'),
    );
  }

  const checkVersion =
    version?.toLowerCase() === 'inactive' ? 'inactive' : 'active';

  const functionGroupName = function_group_name.toUpperCase();
  const functionModuleName = function_module_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'CheckFunctionModuleLow', detail },
    () =>
      inCheckedGroup(context, functionGroupName, functionModuleName, () =>
        withAdtHeaders(context, 'functionModule.check', (headers) =>
          createAdtClient(connection, logger)
            .getFunctionModule(resultsFor(functionModuleDocuments))
            .check({ functionModuleName, functionGroupName }, checkVersion, {
              headers,
              analyse: analyseCheckTool,
            }),
        ),
      ),
    project(detail, terseCheck),
  );
}

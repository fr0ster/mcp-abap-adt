import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckFunctionGroupLow Handler - Syntax check for ABAP Function Group
 *
 * Uses AdtClient.getFunctionGroup().check from @mcp-abap-adt/adt-clients 19.
 *
 * The shipped `check(config, status, options)` reads `status === 'active' ?
 * 'active' : 'inactive'`, so the handler names the version itself (#181). A
 * function group is always checked in its active version: SAP takes the
 * caller's inactive function modules and includes into that check, but not an
 * inactive main program of the group, so both values check active (#498).
 * Verified against `AdtFunctionGroup.js`.
 */

import { functionGroupDocuments } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { checkTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseCheckTool } from '../../../lib/strategies/checkRun';
import type { CheckedVersion } from '../../../lib/strategies/checkVersion';
import { detailOf } from '../../../lib/strategies/detail';
import { project, terseCheck } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'CheckFunctionGroupLow',
  available_in: ['onprem', 'cloud'] as const,
  description: checkTool({
    tag: 'low-level',
    object: 'an ABAP function group',
  }),
  inputSchema: z.object({
    function_group_name: z.string().describe('FunctionGroup name.'),
    version: z
      .enum(['active', 'inactive'])
      .optional()
      .describe(
        'Both values check the active version with your inactive function modules and includes. An inactive main program of the group is not checked.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type CheckFunctionGroupArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCheckFunctionGroup(
  context: HandlerContext,
  args: CheckFunctionGroupArgs,
) {
  const { connection, logger } = context;
  const { function_group_name } = args;

  if (!function_group_name) {
    return return_error(new Error('function_group_name is required'));
  }

  const functionGroupName = function_group_name.toUpperCase();
  const detail = detailOf(args);
  const checkedVersion: CheckedVersion = 'active';

  return answer(
    {
      tool: 'CheckFunctionGroupLow',
      detail,
      beside: () => ({ version: checkedVersion }),
    },
    () =>
      withAdtHeaders(context, 'functionGroup.check', (headers) =>
        createAdtClient(connection, logger)
          .getFunctionGroup(resultsFor(functionGroupDocuments))
          .check({ functionGroupName }, checkedVersion, {
            headers,
            analyse: analyseCheckTool,
          }),
      ),
    project(detail, terseCheck),
  );
}

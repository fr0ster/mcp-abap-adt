import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckClass Handler - Syntax check for ABAP Class
 *
 * Uses AdtClient.getClass().check from @mcp-abap-adt/adt-clients 19. Can check
 * an existing class (active/inactive) or hypothetical source code passed in
 * `source_code`, without creating the object.
 */

import { classDocuments } from '@mcp-abap-adt/adt-clients';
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
  name: 'CheckClassLow',
  available_in: ['onprem', 'cloud'] as const,
  description: checkTool({
    tag: 'low-level',
    object: 'an ABAP class',
    how: 'as stored or as the source given',
  }),
  inputSchema: z.object({
    class_name: z.string().describe('Class name'),
    version: z
      .enum(['active', 'inactive'])
      .optional()
      .describe(
        "Version to check: 'active' (last activated) or 'inactive' (current unsaved). Default: active",
      ),
    source_code: z
      .string()
      .optional()
      .describe(
        'Optional: source code to validate. If provided, validates hypothetical code without creating object. Must include complete CLASS DEFINITION and IMPLEMENTATION sections.',
      ),
    ...DETAIL_SHAPE,
  }),
} as const;

type CheckClassArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCheckClass(
  context: HandlerContext,
  args: CheckClassArgs,
) {
  const { connection, logger } = context;
  const { class_name, version = 'active', source_code } = args;

  if (!class_name) {
    return return_error(new Error('class_name is required'));
  }

  const checkVersion =
    version?.toLowerCase() === 'inactive' ? 'inactive' : 'active';

  const className = class_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'CheckClassLow', detail },
    () =>
      withAdtHeaders(context, 'class.check', (headers) =>
        createAdtClient(connection, logger)
          .getClass(resultsFor(classDocuments))
          .check({ className, source: source_code }, checkVersion, {
            headers,
            analyse: analyseCheckTool,
          }),
      ),
    project(detail, terseCheck),
  );
}

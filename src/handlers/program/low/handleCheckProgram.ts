import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckProgramLow Handler - Syntax check for ABAP Program
 *
 * Uses AdtClient.getProgram().check from @mcp-abap-adt/adt-clients 19.
 *
 * `active` names the version to SAP; `inactive` and no `version` are
 * `checkWorkingArea`, one check run that names no version (`partsCheck.ts`,
 * #498).
 */

import { programDocuments } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { checkTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseCheckTool } from '../../../lib/strategies/checkRun';
import { detailOf } from '../../../lib/strategies/detail';
import {
  namesNoVersion,
  PARTS_VERSION_TEXT,
  terseCheckOf,
} from '../../../lib/strategies/partsCheck';
import { project } from '../../../lib/strategies/projections';
import { resultsFor } from '../../../lib/strategies/resultSets';
import { return_error } from '../../../lib/utils';

export const TOOL_DEFINITION = {
  name: 'CheckProgramLow',
  available_in: ['onprem', 'cloud'] as const,
  description: checkTool({
    tag: 'low-level',
    object: 'an ABAP program or report',
  }),
  inputSchema: z.object({
    program_name: z.string().describe('Program name.'),
    version: z
      .enum(['active', 'inactive'])
      .optional()
      .describe(PARTS_VERSION_TEXT),
    ...DETAIL_SHAPE,
  }),
} as const;

type CheckProgramArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleCheckProgram(
  context: HandlerContext,
  args: CheckProgramArgs,
) {
  const { connection, logger } = context;
  const { program_name } = args;

  if (!program_name) {
    return return_error(new Error('program_name is required'));
  }

  const programName = program_name.toUpperCase();
  const detail = detailOf(args);

  return answer(
    { tool: 'CheckProgramLow', detail },
    () => {
      const program = createAdtClient(connection, logger).getProgram(
        resultsFor(programDocuments),
      );
      return namesNoVersion(args.version)
        ? withAdtHeaders(context, 'program.checkWorkingArea', (headers) =>
            program.checkWorkingArea(
              { programName },
              { headers, analyse: analyseCheckTool },
            ),
          )
        : withAdtHeaders(context, 'program.check', (headers) =>
            program.check({ programName }, 'active', {
              headers,
              analyse: analyseCheckTool,
            }),
          );
    },
    project(detail, terseCheckOf(args.version)),
  );
}

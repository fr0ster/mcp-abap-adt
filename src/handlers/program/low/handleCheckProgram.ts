import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckProgramLow Handler - Syntax check for ABAP Program
 *
 * Uses AdtClient.getProgram().check from @mcp-abap-adt/adt-clients 19.
 *
 * `active` (the default, #181) names the version to SAP; `inactive` is
 * `checkWorkingArea`, one check run that names no version (#498): a program
 * is a main program and its includes, each active or inactive on its own,
 * SAP takes `chkrun:version` for the main program alone, and `inactive` of a
 * main program with no inactive version checked an empty text. Naming none,
 * SAP checks each part inactive where the caller has it so.
 */

import { programDocuments } from '@mcp-abap-adt/adt-clients';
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
      .describe(
        'Which version of the main program to check: "active" (default), or "inactive" where it has one. Your other inactive parts are always checked too.',
      ),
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
      return args.version === 'inactive'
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
    project(detail, terseCheck),
  );
}

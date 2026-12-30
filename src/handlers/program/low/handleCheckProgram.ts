import * as z from 'zod';
import { DETAIL_SHAPE } from '../../../lib/strategies/detail';
/**
 * CheckProgramLow Handler - Syntax check for ABAP Program
 *
 * Uses AdtClient.getProgram().check from @mcp-abap-adt/adt-clients 19.
 *
 * The shipped `check(config, status, options)` reads `status === 'active' ?
 * 'active' : 'inactive'`, so the handler names the version itself: active
 * unless `version` is `inactive` (#181). A program has an inactive version
 * only when its metadata says so, so an inactive check reads the metadata once
 * and checks the inactive version when it exists, else the active one with the
 * caller's inactive includes (#498). `checkProgram(connection,
 * config.programName, version, config.source, contentType)` also reads a
 * fourth argument for an unsaved source; this tool has no `source_code`
 * parameter, so nothing is forwarded there. Verified against `AdtProgram.js`.
 */

import { programDocuments } from '@mcp-abap-adt/adt-clients';
import { withAdtHeaders } from '../../../lib/adtHeaders/withAdtHeaders';
import { answer } from '../../../lib/answer';
import { createAdtClient } from '../../../lib/clients';
import { checkTool } from '../../../lib/description';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { analyseCheckTool } from '../../../lib/strategies/checkRun';
import {
  type CheckedVersion,
  withProgramVersionOn,
} from '../../../lib/strategies/checkVersion';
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
        'Pass `inactive` right after a write: it checks the inactive version, or the active version with your inactive includes when the program has no inactive version.',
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
  const requested: CheckedVersion =
    args.version === 'inactive' ? 'inactive' : 'active';
  const client = createAdtClient(connection, logger);
  let checkedVersion: CheckedVersion | undefined;

  return answer(
    {
      tool: 'CheckProgramLow',
      detail,
      beside: () =>
        checkedVersion === undefined ? undefined : { version: checkedVersion },
    },
    () =>
      withProgramVersionOn(client, programName, requested, (version) => {
        checkedVersion = version;
        return withAdtHeaders(context, 'program.check', (headers) =>
          client
            .getProgram(resultsFor(programDocuments))
            .check({ programName }, version, {
              headers,
              analyse: analyseCheckTool,
            }),
        );
      }),
    project(detail, terseCheck),
  );
}

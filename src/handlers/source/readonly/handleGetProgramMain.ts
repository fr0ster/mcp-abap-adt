/**
 * `GetProgramMain` (granular reads): a program's main source as SAP holds it
 * — its `INCLUDE` statements not expanded — or a range of it, with its
 * include, line count, `source_hash` and `etag`, read as the part reads read
 * it (through the read buffer), so a partial update can follow.
 */

import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { PART_DETAIL_SHAPE } from '../../../lib/sourceParts/schema';
import { detailOf } from '../../../lib/strategies/detail';
import { GetProgramMainSchema } from '../../../lib/structuredAnswers';
import { readProgramMain, UNIT_RANGE_SHAPE } from './granularReads';

export const TOOL_DEFINITION = {
  name: 'GetProgramMain',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads the main source of a program as stored, its INCLUDE statements unexpanded.',
    ),
  }),
  inputSchema: z.object({
    program_name: requiredText('program_name is required').describe(
      'Program name.',
    ),
    version: READ_VERSION_FIELD,
    ...PART_DETAIL_SHAPE,
    ...UNIT_RANGE_SHAPE,
  }),
  outputSchema: GetProgramMainSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetProgramMain(
  context: HandlerContext,
  args: Args,
) {
  return readProgramMain(context, {
    program_name: args.program_name,
    version: args.version,
    start_line: args.start_line,
    end_line: args.end_line,
    detail: detailOf(args),
  });
}

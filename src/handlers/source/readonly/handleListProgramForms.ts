/**
 * `ListProgramForms` (granular reads): the forms of a program (`PROG/PU`), grouped by include, each with its first and last line — names and lines only, no ref,
 * no address, no interface text.
 */

import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { ListProgramFormsSchema } from '../../../lib/structuredAnswers';
import { listUnits } from './granularReads';

export const TOOL_DEFINITION = {
  name: 'ListProgramForms',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Lists the forms of a program and the includes that hold them.',
    ),
  }),
  inputSchema: z.object({
    program_name: requiredText('program_name is required').describe(
      'Program name.',
    ),
    version: READ_VERSION_FIELD,
  }),
  outputSchema: ListProgramFormsSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleListProgramForms(
  context: HandlerContext,
  args: Args,
) {
  return listUnits(context, {
    tool: 'ListProgramForms',
    object: { type: 'PROG/P', name: args.program_name.toUpperCase() },
    version: args.version,
    kind: 'forms',
  });
}

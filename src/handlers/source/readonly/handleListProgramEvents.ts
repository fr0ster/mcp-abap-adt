/**
 * `ListProgramEvents` (granular reads): the event blocks of a program (`PROG/PE`), grouped by include, each with its first and last line and, for a name repeated in its include, its occurrence — names and lines only, no ref,
 * no address, no interface text.
 */

import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { ListProgramEventsSchema } from '../../../lib/structuredAnswers';
import { listUnits } from './granularReads';

export const TOOL_DEFINITION = {
  name: 'ListProgramEvents',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Lists the event blocks of a program and the includes that hold them.',
    ),
  }),
  inputSchema: z.object({
    program_name: requiredText('program_name is required').describe(
      'Program name.',
    ),
    version: READ_VERSION_FIELD,
  }),
  outputSchema: ListProgramEventsSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleListProgramEvents(
  context: HandlerContext,
  args: Args,
) {
  return listUnits(context, {
    tool: 'ListProgramEvents',
    object: { type: 'PROG/P', name: args.program_name.toUpperCase() },
    version: args.version,
    kind: 'events',
  });
}

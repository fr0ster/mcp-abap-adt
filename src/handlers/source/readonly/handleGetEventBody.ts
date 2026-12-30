/**
 * `GetEventBody` (granular reads): One event block of a program, from its event statement to the next block; a block that runs across an `INCLUDE` is read in its segments. Optionally a range of it in the include's numbering, as the event list gives its lines. One unit by name; an unknown
 * name is `not_found`.
 */

import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { ELEMENT_TYPES } from '../../../lib/sourceParts/elementTypes';
import { eventTypeOf } from '../../../lib/sourceParts/includeUnits';
import { PART_DETAIL_SHAPE } from '../../../lib/sourceParts/schema';
import { detailOf } from '../../../lib/strategies/detail';
import { GetSourcePartSchema } from '../../../lib/structuredAnswers';
import { includeRange, readUnit, UNIT_RANGE_SHAPE } from './granularReads';

export const TOOL_DEFINITION = {
  name: 'GetEventBody',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose('Reads one event block of a program.'),
  }),
  inputSchema: z.object({
    program_name: requiredText('program_name is required').describe(
      'Program name.',
    ),
    event_name: requiredText('event_name is required').describe(
      'Event name as the event list gives it.',
    ),
    occurrence: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        'Which block of a repeated event name in its include, from 1, as the event list gives it.',
      ),
    include: z
      .string()
      .optional()
      .describe(
        'The include the event list names, for an event name found in several includes.',
      ),
    version: READ_VERSION_FIELD,
    ...PART_DETAIL_SHAPE,
    ...UNIT_RANGE_SHAPE,
  }),
  outputSchema: GetSourcePartSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetEventBody(context: HandlerContext, args: Args) {
  return readUnit(context, {
    tool: 'GetEventBody',
    objectType: 'PROG/P',
    objectName: args.program_name.toUpperCase(),
    version: args.version,
    detail: detailOf(args),
    address: {
      type: ELEMENT_TYPES.programEvent,
      name: args.event_name,
      occurrence: args.occurrence,
      include: args.include,
    },
    typedBy: eventTypeOf,
    range: includeRange(args),
  });
}

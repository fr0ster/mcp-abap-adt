/**
 * `GetClassDefinition` (granular reads): The definition of a class — `CLASS … DEFINITION` to its `ENDCLASS`, its sections, declarations and method declarations — as `GetSourcePart` reads the class element on its definition side; optionally a range of it in the include's numbering. One unit by name; an unknown
 * name is `not_found`.
 */

import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { PART_DETAIL_SHAPE } from '../../../lib/sourceParts/schema';
import { detailOf } from '../../../lib/strategies/detail';
import { GetSourcePartSchema } from '../../../lib/structuredAnswers';
import { includeRange, readUnit, UNIT_RANGE_SHAPE } from './granularReads';

export const TOOL_DEFINITION = {
  name: 'GetClassDefinition',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads the definition of a class: its sections and declarations.',
    ),
  }),
  inputSchema: z.object({
    class_name: requiredText('class_name is required').describe('Class name.'),
    version: READ_VERSION_FIELD,
    ...PART_DETAIL_SHAPE,
    ...UNIT_RANGE_SHAPE,
  }),
  outputSchema: GetSourcePartSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetClassDefinition(
  context: HandlerContext,
  args: Args,
) {
  return readUnit(context, {
    tool: 'GetClassDefinition',
    objectType: 'CLAS/OC',
    objectName: args.class_name.toUpperCase(),
    version: args.version,
    detail: detailOf(args),
    address: {
      type: 'CLAS/OC',
      name: args.class_name.toUpperCase(),
      side: 'definition',
    },
    range: includeRange(args),
  });
}

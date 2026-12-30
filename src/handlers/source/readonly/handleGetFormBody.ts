/**
 * `GetFormBody` (granular reads): One form of a program or, by one of its includes, of a function group (`FORM … ENDFORM`), in whichever include holds it; optionally a range of it in the include's numbering. One unit by name; an unknown
 * name is `not_found`.
 */

import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { ELEMENT_TYPES } from '../../../lib/sourceParts/elementTypes';
import { formTypeOf } from '../../../lib/sourceParts/includeUnits';
import { PART_DETAIL_SHAPE } from '../../../lib/sourceParts/schema';
import { detailOf } from '../../../lib/strategies/detail';
import { GetSourcePartSchema } from '../../../lib/structuredAnswers';
import { includeRange, readUnit, UNIT_RANGE_SHAPE } from './granularReads';

export const TOOL_DEFINITION = {
  name: 'GetFormBody',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose('Reads one form of a program.'),
  }),
  inputSchema: z.object({
    program_name: requiredText('program_name is required').describe(
      'Program name.',
    ),
    form_name: requiredText('form_name is required').describe('Form name.'),
    version: READ_VERSION_FIELD,
    ...PART_DETAIL_SHAPE,
    ...UNIT_RANGE_SHAPE,
  }),
  outputSchema: GetSourcePartSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetFormBody(context: HandlerContext, args: Args) {
  return readUnit(context, {
    tool: 'GetFormBody',
    objectType: 'PROG/P',
    objectName: args.program_name.toUpperCase(),
    version: args.version,
    detail: detailOf(args),
    address: {
      type: ELEMENT_TYPES.programForm,
      name: args.form_name.toUpperCase(),
    },
    typedBy: formTypeOf,
    range: includeRange(args),
  });
}

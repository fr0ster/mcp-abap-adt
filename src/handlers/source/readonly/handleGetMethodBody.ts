/**
 * `GetMethodBody` (granular reads): One method's implementation (`METHOD … ENDMETHOD`): of the class itself (`CLAS/OM`) or, with `local_class`, of a local or test class (`CLAS/OLD`); optionally a range of it in the include's numbering. One unit by name; an unknown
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
import {
  includeRange,
  LOCAL_CLASS_SHAPE,
  readMethod,
  UNIT_RANGE_SHAPE,
} from './granularReads';

export const TOOL_DEFINITION = {
  name: 'GetMethodBody',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose('Reads the implementation of one method of a class.'),
  }),
  inputSchema: z.object({
    class_name: requiredText('class_name is required').describe('Class name.'),
    method_name: requiredText('method_name is required').describe(
      'Method name, as the method list gives it.',
    ),
    ...LOCAL_CLASS_SHAPE,
    version: READ_VERSION_FIELD,
    ...PART_DETAIL_SHAPE,
    ...UNIT_RANGE_SHAPE,
  }),
  outputSchema: GetSourcePartSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetMethodBody(context: HandlerContext, args: Args) {
  return readMethod(context, {
    tool: 'GetMethodBody',
    class_name: args.class_name,
    method_name: args.method_name,
    local_class: args.local_class,
    version: args.version,
    detail: detailOf(args),
    range: includeRange(args),
  });
}

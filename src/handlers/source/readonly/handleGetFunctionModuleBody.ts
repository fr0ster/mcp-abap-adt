/**
 * `GetFunctionModuleBody` (granular reads): A function module's source, `FUNCTION` to `ENDFUNCTION` (the `FUGR/FF` part); optionally a range of it in the include's numbering. One unit by name; an unknown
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
  name: 'GetFunctionModuleBody',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose('Reads the source of one function module.'),
  }),
  inputSchema: z.object({
    function_module_name: requiredText(
      'function_module_name is required',
    ).describe('Function module name.'),
    function_group_name: z
      .string()
      .optional()
      .describe(
        'Its function group; without it, the group the repository search names.',
      ),
    version: READ_VERSION_FIELD,
    ...PART_DETAIL_SHAPE,
    ...UNIT_RANGE_SHAPE,
  }),
  outputSchema: GetSourcePartSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetFunctionModuleBody(
  context: HandlerContext,
  args: Args,
) {
  return readUnit(context, {
    tool: 'GetFunctionModuleBody',
    objectType: 'FUGR/FF',
    objectName: args.function_module_name.toUpperCase(),
    functionGroup: args.function_group_name?.toUpperCase(),
    version: args.version,
    detail: detailOf(args),
    address: {
      type: 'FUGR/FF',
      name: args.function_module_name.toUpperCase(),
    },
    range: includeRange(args),
  });
}

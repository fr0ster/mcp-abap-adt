/**
 * `GetMethodSignature` (granular reads): One method's declaration in its class's definition (`METHODS …`): the `CLAS/OM` part on its definition side. One unit by name; an unknown
 * name is `not_found`.
 */

import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { PART_DETAIL_SHAPE } from '../../../lib/sourceParts/schema';
import { GetSourcePartSchema } from '../../../lib/structuredAnswers';
import { readUnit } from './granularReads';

export const TOOL_DEFINITION = {
  name: 'GetMethodSignature',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Reads the declaration of one method of a class: its parameters and exceptions.',
    ),
  }),
  inputSchema: z.object({
    class_name: requiredText('class_name is required').describe('Class name.'),
    method_name: requiredText('method_name is required').describe(
      'Method name, as the method list gives it.',
    ),
    version: READ_VERSION_FIELD,
    ...PART_DETAIL_SHAPE,
  }),
  outputSchema: GetSourcePartSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleGetMethodSignature(
  context: HandlerContext,
  args: Args,
) {
  return readUnit(context, {
    tool: 'GetMethodSignature',
    objectType: 'CLAS/OC',
    objectName: args.class_name.toUpperCase(),
    version: args.version,
    detail: args.detail,
    address: {
      type: 'CLAS/OM',
      name: args.method_name.toUpperCase(),
      side: 'definition',
    },
    range: undefined,
  });
}

/**
 * `ListClassMethods` (granular reads): the methods of a class by the class that holds them — the class itself (`CLAS/OM`), each local and test class (`CLAS/OLD`) — each class with its includes, each method with its definition's and implementation's first and last line, from the class's outline alone — names and lines only, no ref,
 * no address, no interface text.
 */

import * as z from 'zod';
import { purpose, toolDescription } from '../../../lib/description';
import { requiredText } from '../../../lib/handlers/argumentRules';
import type { HandlerContext } from '../../../lib/handlers/interfaces';
import { READ_VERSION_FIELD } from '../../../lib/handlers/readVersion';
import { ListClassMethodsSchema } from '../../../lib/structuredAnswers';
import { listUnits } from './granularReads';

export const TOOL_DEFINITION = {
  name: 'ListClassMethods',
  available_in: ['onprem', 'cloud'] as const,
  description: toolDescription({
    tag: 'read-only',
    purpose: purpose(
      'Lists the methods of a class and of its local and test classes, and where each is declared and implemented.',
    ),
  }),
  inputSchema: z.object({
    class_name: requiredText('class_name is required').describe('Class name.'),
    version: READ_VERSION_FIELD,
  }),
  outputSchema: ListClassMethodsSchema,
} as const;

type Args = z.output<typeof TOOL_DEFINITION.inputSchema>;

export async function handleListClassMethods(
  context: HandlerContext,
  args: Args,
) {
  return listUnits(context, {
    tool: 'ListClassMethods',
    object: { type: 'CLAS/OC', name: args.class_name.toUpperCase() },
    version: args.version,
    kind: 'methods',
  });
}

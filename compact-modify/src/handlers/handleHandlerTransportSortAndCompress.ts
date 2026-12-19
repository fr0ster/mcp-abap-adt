import {
  compactOf,
  compactTransportSortAndCompressSchema,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleSortAndCompressTransportTask,
  WRITE_DEFINITIONS,
  withCriticalSection,
} from '@mcp-abap-adt/lib/handlers/write';
import type * as z from 'zod';
import { namingCompactTools } from './compactConfirmWith';

export const TOOL_DEFINITION = {
  name: 'HandlerTransportSortAndCompress',
  available_in: ['onprem', 'cloud'] as const,
  description: compactOf(
    WRITE_DEFINITIONS.SortAndCompressTransportTask.description,
  ),
  inputSchema: compactTransportSortAndCompressSchema,
} as const;

type HandlerTransportSortAndCompressArgs = z.output<
  typeof TOOL_DEFINITION.inputSchema
>;

export async function handleHandlerTransportSortAndCompress(
  context: HandlerContext,
  args: HandlerTransportSortAndCompressArgs,
) {
  return namingCompactTools(
    await withCriticalSection(
      handleSortAndCompressTransportTask,
      () => context.connection,
    )(context, args),
  );
}

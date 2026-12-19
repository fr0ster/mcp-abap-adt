import {
  compactTransportObjectSchema,
  handlerTransportObjectDefinition,
  TRANSPORT_OBJECT_ACTIONS,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleAddTransportObject,
  handleRemoveTransportObject,
  withCriticalSection,
} from '@mcp-abap-adt/lib/handlers/write';
import type * as z from 'zod';
import { namingCompactTools } from './compactConfirmWith';

export const TOOL_DEFINITION = {
  name: 'HandlerTransportObject',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerTransportObjectDefinition(TRANSPORT_OBJECT_ACTIONS),
  inputSchema: compactTransportObjectSchema,
} as const;

type HandlerTransportObjectArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * One entry of a transport task: `action: 'add'` is the full set's
 * AddTransportObject, `action: 'remove'` its RemoveTransportObject, each in
 * the critical section the full tool runs in (SAP locks the object).
 */
export async function handleHandlerTransportObject(
  context: HandlerContext,
  args: HandlerTransportObjectArgs,
) {
  const connection = () => context.connection;
  const { action, position, ...entry } = args;
  return namingCompactTools(
    action === 'remove'
      ? await withCriticalSection(handleRemoveTransportObject, connection)(
          context,
          { ...entry, position: position ?? '' },
        )
      : await withCriticalSection(handleAddTransportObject, connection)(
          context,
          entry,
        ),
  );
}

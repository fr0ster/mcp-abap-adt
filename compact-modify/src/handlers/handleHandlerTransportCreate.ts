import {
  compactTransportCreateSchema,
  handlerTransportCreateDefinition,
  TRANSPORT_CREATE_ACTIONS,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleCreateTransport,
  handleCreateTransportTask,
  withCriticalSection,
} from '@mcp-abap-adt/lib/handlers/write';
import type * as z from 'zod';
import { namingCompactTools } from './compactConfirmWith';

export const TOOL_DEFINITION = {
  name: 'HandlerTransportCreate',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerTransportCreateDefinition(TRANSPORT_CREATE_ACTIONS),
  inputSchema: compactTransportCreateSchema,
} as const;

type HandlerTransportCreateArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * `action: 'create_request'` (the default) is the full set's CreateTransport,
 * `action: 'create_task'` its CreateTransportTask, each in the critical section
 * the full tool runs in. The schema refuses the other action's arguments.
 */
export async function handleHandlerTransportCreate(
  context: HandlerContext,
  args: HandlerTransportCreateArgs,
) {
  const connection = () => context.connection;
  const { task_type, detail } = args;
  if (args.action === 'create_task') {
    return namingCompactTools(
      await withCriticalSection(handleCreateTransportTask, connection)(
        context,
        {
          transport_number: args.transport_number ?? '',
          target_user: args.target_user ?? '',
          task_type,
          detail,
        },
      ),
    );
  }
  return namingCompactTools(
    await withCriticalSection(handleCreateTransport, connection)(context, {
      transport_type: args.transport_type,
      description: args.description ?? '',
      target_system: args.target_system,
      owner: args.owner,
      task_type,
      detail,
    }),
  );
}

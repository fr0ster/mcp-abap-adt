import {
  compactTransportSchema,
  handlerTransportDefinition,
  TRANSPORT_ACTIONS,
} from '@mcp-abap-adt/lib/compact-shared';
import type { HandlerContext } from '@mcp-abap-adt/lib/handlers';
import {
  handleAddTransportObject,
  handleCreateTransport,
  handleCreateTransportTask,
  handleMoveTransportObjects,
  handleRemoveTransportObject,
  handleSortAndCompressTransportTask,
  withCriticalSection,
} from '@mcp-abap-adt/lib/handlers/write';
import type * as z from 'zod';
import { namingCompactTools } from './compactConfirmWith';

export const TOOL_DEFINITION = {
  name: 'HandlerTransport',
  available_in: ['onprem', 'cloud'] as const,
  ...handlerTransportDefinition(TRANSPORT_ACTIONS),
  inputSchema: compactTransportSchema,
} as const;

type HandlerTransportArgs = z.output<typeof TOOL_DEFINITION.inputSchema>;

/**
 * Every transport write, one full tool's call per `action`, in the critical
 * section the full tools run in (SAP locks the object of an entry). The
 * schema refuses what the action does not take and what it misses; what is
 * still absent here is refused by the full tool, in its own words.
 */
export async function handleHandlerTransport(
  context: HandlerContext,
  args: HandlerTransportArgs,
) {
  return namingCompactTools(
    await withCriticalSection(write, () => context.connection)(context, args),
  );
}

async function write(context: HandlerContext, args: HandlerTransportArgs) {
  const { action, detail, task_type } = args;
  const transport_number = args.transport_number ?? '';
  switch (action) {
    case 'create_request':
      return handleCreateTransport(context, {
        description: args.description ?? '',
        transport_type: args.transport_type,
        target_system: args.target_system,
        owner: args.owner,
        task_type,
        detail,
      });
    case 'create_task':
      return handleCreateTransportTask(context, {
        transport_number,
        target_user: args.target_user ?? '',
        task_type,
        detail,
      });
    case 'add_object':
      return handleAddTransportObject(context, {
        transport_number,
        object_name: args.object_name ?? '',
        object_type: args.object_type ?? '',
        pgmid: args.pgmid,
        detail,
      });
    case 'remove_object':
      return handleRemoveTransportObject(context, {
        transport_number,
        object_name: args.object_name ?? '',
        object_type: args.object_type ?? '',
        position: args.position ?? '',
        pgmid: args.pgmid,
        detail,
      });
    case 'move_objects':
      return handleMoveTransportObjects(context, {
        transport_number,
        target_number: args.target_number ?? '',
        objects: args.objects ?? [],
        detail,
      });
    case 'sort_and_compress':
      return handleSortAndCompressTransportTask(context, {
        transport_number,
        detail,
      });
  }
}

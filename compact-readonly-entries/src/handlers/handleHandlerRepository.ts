import {
  type RepositoryAction,
  repositoryCoreArguments,
  repositoryDefinition,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '@mcp-abap-adt/lib/handlers';
import {
  READ_DEFINITIONS as D,
  handleDescribeByList,
  handleGetAdtTypes,
  handleGetInactiveObjects,
  handleGetIncludesList,
  handleGetObjectsList,
  handleGetStructuresList,
  handleGetTransaction,
  handleGetTypeInfo,
} from '@mcp-abap-adt/lib/handlers/read';
import type * as z from 'zod';

const TARGETS = {
  inactive_objects: defineTool(D.GetInactiveObjects, handleGetInactiveObjects),
  transaction: defineTool(D.GetTransaction, handleGetTransaction),
  adt_types: defineTool(D.GetAdtTypes, handleGetAdtTypes),
  describe: defineTool(D.DescribeByList, handleDescribeByList),
  object_list: defineTool(D.GetObjectsList, handleGetObjectsList),
  include_tree: defineTool(D.GetIncludesList, handleGetIncludesList),
  structures: defineTool(D.GetStructuresList, handleGetStructuresList),
  type_info: defineTool(D.GetTypeInfo, handleGetTypeInfo),
} as const satisfies Readonly<Record<RepositoryAction, HandlerEntry>>;

export const TOOL_DEFINITION = {
  name: 'HandlerRepository',
  available_in: ['onprem', 'cloud'],
  ...repositoryDefinition(),
} as const;

export async function handleHandlerRepository(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  // The Compact long-read wrapper owns this run.
  const { action, background: _background, ...given } = args;
  return TARGETS[action].call(context, repositoryCoreArguments(action, given));
}

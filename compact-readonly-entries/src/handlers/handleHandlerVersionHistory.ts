import {
  type VersionAction,
  versionHistoryDefinition,
} from '@mcp-abap-adt/lib/compact-shared';
import {
  defineTool,
  type HandlerContext,
  type HandlerEntry,
} from '@mcp-abap-adt/lib/handlers';
import {
  READ_DEFINITIONS as D,
  handleGetObjectVersionDiff,
  handleGetObjectVersionSource,
  handleGetObjectVersions,
} from '@mcp-abap-adt/lib/handlers/read';
import type * as z from 'zod';

const TARGETS = {
  list: defineTool(D.GetObjectVersions, handleGetObjectVersions),
  source: defineTool(D.GetObjectVersionSource, handleGetObjectVersionSource),
  diff: defineTool(D.GetObjectVersionDiff, handleGetObjectVersionDiff),
} as const satisfies Readonly<Record<VersionAction, HandlerEntry>>;

export const TOOL_DEFINITION = {
  name: 'HandlerVersionHistory',
  available_in: ['onprem', 'cloud'],
  ...versionHistoryDefinition(),
} as const;

export async function handleHandlerVersionHistory(
  context: HandlerContext,
  args: z.output<typeof TOOL_DEFINITION.inputSchema>,
) {
  const { action, ...given } = args;
  return TARGETS[action].call(context, given);
}

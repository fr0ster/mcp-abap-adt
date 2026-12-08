import type {
  McpServer,
  ToolCallback,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import type * as z from 'zod';
import type { CallAnswer } from '../../embeddable/admission/admitAndExecute';
import type { SearchMeta } from '../listedTool';
import { mcpToolAnswer } from '../toolResult';

export interface StructuredContentOptions {
  structuredContent?: boolean | undefined;
}

/** Register the schema and gate the callback together, at the MCP boundary. */
export function registerStructuredTool(
  server: McpServer,
  name: string,
  config: {
    description: string;
    inputSchema: z.ZodObject;
    outputSchema?: z.ZodObject | undefined;
    _meta?: SearchMeta;
  },
  enabled: boolean,
  callback: (
    args: Parameters<ToolCallback<z.ZodObject>>[0],
    extra: Parameters<ToolCallback<z.ZodObject>>[1],
  ) => CallAnswer | Promise<CallAnswer>,
) {
  const { outputSchema, ...legacy } = config;
  return server.registerTool(
    name,
    {
      ...legacy,
      ...(enabled && outputSchema !== undefined ? { outputSchema } : {}),
    },
    async (args, extra) => mcpToolAnswer(await callback(args, extra), enabled),
  );
}

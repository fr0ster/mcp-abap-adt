import type {
  McpServer,
  ToolCallback,
} from '@modelcontextprotocol/sdk/server/mcp.js';
import type * as z from 'zod';
import type { CallAnswer } from '../../embeddable/admission/admitAndExecute';
import type { ToolPattern } from '../config/readOnlyHint';
import type { SearchMeta } from '../listedTool';
import { mcpToolAnswer } from '../toolResult';
import { inToolCall } from '../wireTrace';

export interface StructuredContentOptions {
  structuredContent?: boolean | undefined;
  /**
   * The configured read-only-hint list (`readOnlyHintOf`): absent, each
   * definition's own mark decides.
   */
  readOnlyHint?: readonly ToolPattern[] | undefined;
}

/**
 * The one place a tool is registered with an MCP server. `config` has no
 * output schema: no `tools/list` of ours carries one (owner, 2026-12-30).
 * With `enabled` the answer's `structuredContent` is sent, unlisted; its
 * schema is the definition's (`toolDefinition.outputSchema`).
 */
export function registerStructuredTool(
  server: McpServer,
  name: string,
  config: {
    description: string;
    inputSchema: z.ZodObject;
    _meta?: SearchMeta;
    /** Present only where the hint is: an unmatched tool has no `annotations` key. */
    annotations?: { readonly readOnlyHint: true } | undefined;
  },
  enabled: boolean,
  callback: (
    args: Parameters<ToolCallback<z.ZodObject>>[0],
    extra: Parameters<ToolCallback<z.ZodObject>>[1],
  ) => CallAnswer | Promise<CallAnswer>,
) {
  const { annotations, ...listed } = config;
  return server.registerTool(
    name,
    {
      ...listed,
      ...(annotations === undefined ? {} : { annotations }),
    },
    // The call's JSON-RPC id names every wire line it makes (`wireTrace.ts`).
    async (args, extra) =>
      inToolCall(extra.requestId, async () =>
        mcpToolAnswer(await callback(args, extra), enabled),
      ),
  );
}

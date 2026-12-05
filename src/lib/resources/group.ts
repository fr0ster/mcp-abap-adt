import * as z from 'zod';
import type { HandlerContext } from '../../handlers/interfaces.js';
import { ServerRefusal } from '../auth/serverRefusal.js';
import { purpose, toolDescription } from '../description/index.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import { defineTool, type HandlerEntry } from '../handlers/interfaces.js';
import { RESOURCE_KINDS } from './index.js';

export const READ_RESOURCE = 'ReadResource';
export const WRITE_RESOURCE = 'WriteResource';

function port(context: HandlerContext) {
  if (context.resources === undefined) {
    throw new ServerRefusal('resource_store_unavailable');
  }
  return context.resources;
}

export class ResourceHandlersGroup extends BaseHandlerGroup {
  protected groupName = 'ResourceHandlers';

  getHandlers(): HandlerEntry[] {
    const read = defineTool(
      {
        name: READ_RESOURCE,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose("Reads a resource's text and metadata."),
        }),
        inputSchema: z.object({
          uri: z.string().min(1).describe('The URI returned for the resource.'),
        }),
      },
      async (context, { uri }) => {
        const record = await port(context).read(uri);
        return { content: [{ type: 'json', json: { ...record } }] };
      },
    );
    const write = defineTool(
      {
        name: WRITE_RESOURCE,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose(
            'Writes text to a resource for later retrieval by URI.',
          ),
        }),
        inputSchema: z.object({
          kind: z
            .enum(RESOURCE_KINDS)
            .default('transfer')
            .describe(
              'Use transfer for temporary data, script for JavaScript, or checkpoint for saved results.',
            ),
          text: z.string().describe('The text to store.'),
          mime_type: z
            .string()
            .min(1)
            .max(127)
            .optional()
            .describe('The MIME type of the text.'),
        }),
      },
      async (context, input) => {
        const { uri, kind, mime_type, bytes } =
          await port(context).write(input);
        return {
          content: [{ type: 'json', json: { uri, kind, mime_type, bytes } }],
        };
      },
    );
    return [read, { ...write, createsState: true as const }].map((entry) => ({
      ...entry,
      connectionless: true,
      scriptResource: true,
    }));
  }
}

import * as z from 'zod';
import type { HandlerContext } from '../../handlers/interfaces.js';
import { ServerRefusal } from '../auth/serverRefusal.js';
import { purpose, toolDescription } from '../description/index.js';
import { BaseHandlerGroup } from '../handlers/base/BaseHandlerGroup.js';
import { defineTool, type HandlerEntry } from '../handlers/interfaces.js';
import { RESOURCE_KINDS, type ResourceReference } from './index.js';

export const READ_RESOURCE = 'ReadResource';
export const WRITE_RESOURCE = 'WriteResource';
export const LIST_RESOURCES = 'ListResources';
export const DISCARD_RESOURCE = 'DiscardResource';
export const WRITE_SCRIPT = 'WriteScript';

function port(context: HandlerContext) {
  if (context.resources === undefined) {
    throw new ServerRefusal('resource_store_unavailable');
  }
  return context.resources;
}

/** A resource's reference as the tools answer it: its scope says whose it is. */
function referenceOf(reference: ResourceReference) {
  const { uri, kind, scope, mime_type, bytes } = reference;
  return { uri, kind, scope, mime_type, bytes };
}

/**
 * The four resource tools (spec §4), served under the same names in the
 * full and the compact sets. Each is `read-only` in the access policy — it
 * changes no SAP object —, `connectionless` (no SAP connection is opened,
 * no SAP user resolved) and callable from a script (`scriptResource`).
 * Each reaches the store through the call's key-bound port: a session
 * resource of the caller's long session, every global one, and (reading
 * only) an operator script. Outside a long session (Streamable HTTP without
 * a `state_handle`) a read reaches global resources and operator scripts, a
 * list or a discard global resources; a write needs a long session.
 */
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
          uri: z
            .string()
            .min(1)
            .describe(
              'The URI WriteResource or ListResources gave, or an operator script (mcp-abap://scripts/<name>.js).',
            ),
        }),
      },
      async (context, { uri }) => {
        const record = await port(context).read(uri);
        return {
          content: [
            {
              type: 'json',
              json: { ...referenceOf(record), text: record.text },
            },
          ],
        };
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
              'transfer: data kept for this session only; script (JavaScript, run by its uri as script_uri) or checkpoint (saved results): kept on the server for every caller where its operator configured a resource directory (scope global), else for this session.',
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
        const reference = await port(context).write(input);
        return { content: [{ type: 'json', json: referenceOf(reference) }] };
      },
    );
    const writeScript = defineTool(
      {
        name: WRITE_SCRIPT,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose(
            'Writes a QuickJS script for later runs by its uri.',
          ),
        }),
        inputSchema: z.object({
          script: z
            .string()
            .describe(
              "The program's body, run as an async function when its uri is passed as script_uri.",
            ),
        }),
      },
      async (context, { script }) => {
        const reference = await port(context).write({
          kind: 'script',
          text: script,
        });
        return { content: [{ type: 'json', json: referenceOf(reference) }] };
      },
    );
    const list = defineTool(
      {
        name: LIST_RESOURCES,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose(
            "Lists this session's resources and the server's global ones.",
          ),
        }),
        inputSchema: z.object({}),
      },
      async (context) => {
        const resources = await port(context).list();
        return {
          content: [
            { type: 'json', json: { resources: resources.map(referenceOf) } },
          ],
        };
      },
    );
    const discard = defineTool(
      {
        name: DISCARD_RESOURCE,
        description: toolDescription({
          tag: 'read-only',
          purpose: purpose(
            "Discards a resource of this session or one of the server's global ones.",
          ),
        }),
        inputSchema: z.object({
          uri: z
            .string()
            .min(1)
            .describe('The URI WriteResource or ListResources gave.'),
        }),
      },
      async (context, { uri }) => {
        const discarded = await port(context).discard(uri);
        return { content: [{ type: 'json', json: { discarded } }] };
      },
    );
    return [
      read,
      { ...write, createsState: true as const },
      { ...writeScript, createsState: true as const },
      list,
      discard,
    ].map((entry) => ({
      ...entry,
      connectionless: true,
      scriptResource: true,
    }));
  }
}

/**
 * The native MCP resources (spec §5): `resources/list` and `resources/read`
 * answer what `ListResources` and `ReadResource` (compact's `HandlerResource`
 * `list` and `read`) answer, through the same
 * port (`resourceTools`). Each is served only where its tool is in the
 * model's view — a denied `ListResources` leaves `resources/list`
 * unregistered, and the method is then not found (`-32601`). No
 * subscription, no paging, no templates.
 *
 * Over Streamable HTTP a session is named only by its
 * `state_handle`, which a native request cannot carry: there the port is
 * built in `providers-only` mode, and only the providers' entries are
 * served. A session's written resources stay reachable through
 * `ListResources` with the handle.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  ErrorCode,
  ListResourcesRequestSchema,
  McpError,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { ServerRefusal } from '../auth/serverRefusal.js';
import {
  isGuideAddress,
  servesResourceAction,
} from '../compact/resourceGroup.js';
import { runWithRequestSignal } from '../requestSignal.js';
import {
  type ListedResource,
  PROVIDER_SCOPE,
  type ResourceTools,
} from './port.js';
import {
  type ProviderView,
  toolFields,
  type ViewTool,
} from './providerView.js';

/** The transport a server's native resources are served on. */
export type NativeResourcesTransport = 'stdio' | 'http';

/** MCP's "resource not found" (`resources/read` of a URI nobody serves). */
export const RESOURCE_NOT_FOUND = -32002;

/** Whether `transport` names its sessions only by a handle a native request cannot carry. */
function providersOnly(transport: NativeResourcesTransport): boolean {
  return transport !== 'stdio';
}

/**
 * A refusal of the port as a JSON-RPC error: `resource_not_available` is
 * "resource not found", any other refusal an internal error in its fixed
 * words. Anything else is passed on as it is.
 */
function asRpcError(thrown: unknown): unknown {
  if (!(thrown instanceof ServerRefusal)) return thrown;
  return thrown.serverRefusal === 'resource_not_available'
    ? new McpError(RESOURCE_NOT_FOUND, thrown.message)
    : new McpError(ErrorCode.InternalError, thrown.message);
}

/**
 * Registers `resources/list` (where `ListResources` is in `view.modelTools`)
 * and `resources/read` (where `ReadResource` is) on `server`, and the
 * resources capability with them; neither, and no capability, where
 * neither tool is. Call it after the tools are registered and before the
 * server connects. Each request runs in its own signal and asks `port()`
 * for the port of that request: on `'http'` it must be built
 * in `providers-only` mode, and only entries of a provider are listed or
 * read there whatever it holds.
 *
 * `resources/list` answers `{ uri, name: uri, description, mimeType }` per
 * entry, in the port's order; `resources/read` the entry's text and MIME
 * type.
 */
export function registerNativeResources(
  server: McpServer,
  port: () => ResourceTools,
  view: ProviderView,
  transport: NativeResourcesTransport,
): void {
  const actions = (tool: ViewTool) => toolFields(tool).values('action');
  const lists = servesResourceAction(view.modelTools, 'list', actions);
  const reads = servesResourceAction(view.modelTools, 'read', actions);
  if (!lists && !reads) return;
  // Compact's guide pages are HandlerHelp's alone, as its HandlerResource
  // serves none of them.
  const guides = view.setKind !== 'compact';
  const served = (resource: ListedResource): boolean =>
    (!providersOnly(transport) || resource.scope === PROVIDER_SCOPE) &&
    (guides || !isGuideAddress(resource.uri));
  server.server.registerCapabilities({ resources: {} });
  if (lists) {
    server.server.setRequestHandler(
      ListResourcesRequestSchema,
      (_request, extra) =>
        runWithRequestSignal(extra.signal, async () => {
          let listed: readonly ListedResource[];
          try {
            listed = await port().list();
          } catch (thrown) {
            throw asRpcError(thrown);
          }
          return {
            resources: listed.filter(served).map((resource) => ({
              uri: resource.uri,
              name: resource.uri,
              ...(resource.description === undefined
                ? {}
                : { description: resource.description }),
              mimeType: resource.mime_type,
            })),
          };
        }),
    );
  }
  if (reads) {
    server.server.setRequestHandler(
      ReadResourceRequestSchema,
      (request, extra) =>
        runWithRequestSignal(extra.signal, async () => {
          const uri = request.params.uri;
          try {
            if (!guides && isGuideAddress(uri)) {
              throw new ServerRefusal('resource_not_available');
            }
            const record = await port().read(uri);
            if (!served(record)) {
              throw new ServerRefusal('resource_not_available');
            }
            return {
              contents: [
                {
                  uri: record.uri,
                  mimeType: record.mime_type,
                  text: record.text,
                },
              ],
            };
          } catch (thrown) {
            throw asRpcError(thrown);
          }
        }),
    );
  }
}

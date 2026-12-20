/**
 * The 2026-07-28 listen stream (`subscriptions/listen`): what the stdio
 * shim and the Streamable HTTP server both answer with. A listen is
 * acknowledged (`notifications/subscriptions/acknowledged`, the honored
 * filter, stamped with the subscription id — the listen request's id), held
 * open, and receives each list change it asked for that the server
 * delivers, stamped with its id; the server closes it with an empty result
 * stamped the same way (the graceful close), a client by cancelling it.
 * The shape follows the official SDK v2's listen routers.
 */
import {
  type ListenFilter,
  SERVER_INFO_META,
  type ServerDiscovery,
} from '@mcp-abap-adt/lib/embeddable';
import {
  ErrorCode,
  type JSONRPCError,
  type JSONRPCNotification,
  type JSONRPCResponse,
  type RequestId,
  type ServerCapabilities,
} from '@modelcontextprotocol/sdk/types.js';

/** The `_meta` key naming the listen subscription a message belongs to. */
export const SUBSCRIPTION_ID_META_KEY =
  'io.modelcontextprotocol/subscriptionId';

/** The list-change notifications a listen filter gates, by method: the filter's field for each. */
export const LISTEN_GATED: ReadonlyMap<string, keyof ListenFilter> = new Map<
  string,
  keyof ListenFilter
>([
  ['notifications/tools/list_changed', 'toolsListChanged'],
  ['notifications/prompts/list_changed', 'promptsListChanged'],
  ['notifications/resources/list_changed', 'resourcesListChanged'],
]);

/** The error of a listen whose `params.notifications` is not an object. */
export const INVALID_LISTEN_ERROR: JSONRPCError['error'] = {
  code: ErrorCode.InvalidParams,
  message: "Invalid params: 'notifications' is required",
};

/**
 * The part of `requested` the server delivers: each list change whose
 * capability states `listChanged`.
 */
export function honoredFilter(
  requested: ListenFilter,
  capabilities: ServerCapabilities,
): ListenFilter {
  const honored: ListenFilter = {};
  if (requested.toolsListChanged && capabilities.tools?.listChanged === true)
    honored.toolsListChanged = true;
  if (
    requested.promptsListChanged &&
    capabilities.prompts?.listChanged === true
  )
    honored.promptsListChanged = true;
  if (
    requested.resourcesListChanged &&
    capabilities.resources?.listChanged === true
  )
    honored.resourcesListChanged = true;
  return honored;
}

/** Whether `honored` delivers nothing: the listen is closed right after its acknowledgment. */
export function deliversNothing(honored: ListenFilter): boolean {
  return (
    honored.toolsListChanged !== true &&
    honored.promptsListChanged !== true &&
    honored.resourcesListChanged !== true
  );
}

/** `notification` stamped with the subscription `id`. */
export function stampedNotification(
  notification: JSONRPCNotification,
  id: RequestId,
): JSONRPCNotification {
  return {
    jsonrpc: '2.0',
    method: notification.method,
    params: {
      ...notification.params,
      _meta: {
        ...notification.params?._meta,
        [SUBSCRIPTION_ID_META_KEY]: id,
      },
    },
  };
}

/** The acknowledgment of the listen `id`: what it will receive. */
export function acknowledgedNotification(
  id: RequestId,
  honored: ListenFilter,
): JSONRPCNotification {
  return stampedNotification(
    {
      jsonrpc: '2.0',
      method: 'notifications/subscriptions/acknowledged',
      params: { notifications: honored },
    },
    id,
  );
}

/** The graceful close of the listen `id`: its empty result, stamped with it and the server's identity. */
export function listenClosedAnswer(
  id: RequestId,
  serverInfo: ServerDiscovery['serverInfo'],
): JSONRPCResponse {
  return {
    jsonrpc: '2.0',
    id,
    result: {
      resultType: 'complete',
      _meta: {
        [SUBSCRIPTION_ID_META_KEY]: id,
        [SERVER_INFO_META]: serverInfo,
      },
    },
  };
}

/**
 * The capabilities a Streamable HTTP `server/discover` states: a list
 * change is delivered only on a long session's listen, and only a profile
 * switch makes one, or an own prompt stored or discarded. So `listChanged`
 * is stated for tools where the instance serves `UseProfile`
 * (`switchServed`), for prompts there and where it offers own prompts
 * (`ownPrompts`), and never for resources.
 */
export function deliveredCapabilities(
  capabilities: ServerCapabilities,
  switchServed: boolean,
  ownPrompts = false,
): ServerCapabilities {
  const delivered: ServerCapabilities = { ...capabilities };
  if (capabilities.tools !== undefined) {
    delivered.tools = { ...capabilities.tools, listChanged: switchServed };
  }
  if (capabilities.prompts !== undefined) {
    delivered.prompts = {
      ...capabilities.prompts,
      listChanged: switchServed || ownPrompts,
    };
  }
  if (capabilities.resources !== undefined) {
    delivered.resources = { ...capabilities.resources, listChanged: false };
  }
  return delivered;
}

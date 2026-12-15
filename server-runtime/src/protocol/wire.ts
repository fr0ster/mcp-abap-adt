/**
 * Every answer the 2026-07-28 shim builds itself (spec §2): the
 * `server/discover` result, the stamp on the SDK's results, and the errors
 * it answers in place of the SDK. The values are the wire's, exact.
 */
import {
  MODERN_PROTOCOL_VERSION,
  SERVER_INFO_META,
  type ServerDiscovery,
  TASKS_EXTENSION,
} from '@mcp-abap-adt/lib/embeddable';
import {
  ErrorCode,
  type JSONRPCError,
  type Result,
} from '@modelcontextprotocol/sdk/types.js';

/** The JSON-RPC error of a modern request claiming another version. */
export const UNSUPPORTED_PROTOCOL_VERSION = -32022;

/**
 * The SDK-answered methods whose result carries the cache fields (`ttlMs:
 * 0`, `cacheScope: 'private'`; `server/discover`, the shim's own, carries
 * them too): the answers depend on the destination and the user, and
 * resources change.
 */
export const CACHEABLE_METHODS: ReadonlySet<string> = new Set([
  'tools/list',
  'prompts/list',
  'resources/list',
  'resources/templates/list',
  'resources/read',
]);

/** The cache fields of a cacheable result. */
const NOT_CACHED = { ttlMs: 0, cacheScope: 'private' } as const;

/**
 * The `server/discover` result: what the instance states of itself, its
 * capabilities with the extensions it serves (`tasks`: the tasks
 * extension), the one supported version.
 */
export function discoverResult(
  discovery: ServerDiscovery,
  tasks: boolean,
): Result {
  return {
    resultType: 'complete',
    supportedVersions: [MODERN_PROTOCOL_VERSION],
    capabilities: {
      ...discovery.capabilities,
      extensions: tasks ? { [TASKS_EXTENSION]: {} } : {},
    },
    ...(discovery.instructions !== undefined && {
      instructions: discovery.instructions,
    }),
    ...NOT_CACHED,
    _meta: { [SERVER_INFO_META]: discovery.serverInfo },
  };
}

/**
 * The SDK's `result` for a modern request of `method`: `resultType:
 * 'complete'` unless it states its own, and the cache fields on a
 * cacheable method.
 */
export function stampedResult(method: string, result: Result): Result {
  return {
    resultType: 'complete',
    ...result,
    ...(CACHEABLE_METHODS.has(method) && NOT_CACHED),
  };
}

/** A modern request claiming `requested`, a version this server does not speak. */
export function unsupportedVersionError(
  requested: string,
): JSONRPCError['error'] {
  return {
    code: UNSUPPORTED_PROTOCOL_VERSION,
    message: `Unsupported protocol version: ${requested}`,
    data: { supported: [MODERN_PROTOCOL_VERSION], requested },
  };
}

/** A method the modern era does not serve here, in the SDK's own words. */
export function methodNotFoundError(method: string): JSONRPCError['error'] {
  return {
    code: ErrorCode.MethodNotFound,
    message: 'Method not found',
    data: { method },
  };
}

/**
 * Every answer the 2026-07-28 shim builds itself (spec §2, §3): the
 * `server/discover` result, the stamp on the SDK's results, a script run's
 * task answers and the server-private marker they are made from, and the
 * errors it answers in place of the SDK. The values are the wire's, exact.
 */
import {
  MODERN_PROTOCOL_VERSION,
  SCRIPT_TASK_MARKER,
  type ScriptRunTasks,
  type ScriptRunTaskView,
  type ScriptTaskMarker,
  SERVER_INFO_META,
  type ServerDiscovery,
  TASK_POLL_INTERVAL_MS,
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

/**
 * The answer to every `tasks/*` of a task that is not available: an
 * unknown id, another session's, one whose session ended, a missing or
 * non-string `taskId` — all alike. A task whose run `StopScript` discarded
 * is available: `cancelled`, with its status message.
 */
export const TASK_NOT_FOUND: JSONRPCError['error'] = {
  code: ErrorCode.InvalidParams,
  message: 'Failed to retrieve task: Task not found',
};

/** The answer to a `tasks/*` whose store read failed, in fixed words. */
export const TASK_UNREADABLE: JSONRPCError['error'] = {
  code: ErrorCode.InternalError,
  message: 'The task could not be read',
};

/** The `tools/call` answer of a run started as a task (spec §3): no TTL. */
export function taskCreatedResult(marker: ScriptTaskMarker): Result {
  return {
    resultType: 'task',
    taskId: marker.handle,
    status: 'working',
    createdAt: marker.started_at,
    lastUpdatedAt: marker.started_at,
    ttlMs: null,
    pollIntervalMs: TASK_POLL_INTERVAL_MS,
  };
}

/**
 * The `tasks/get` answer of the task `taskId`: its status and times, and,
 * once completed, the `tools/call` result the waiting call would have
 * given on this era (stamped as the SDK's own).
 */
export function taskGetResult(taskId: string, view: ScriptRunTaskView): Result {
  return {
    resultType: 'complete',
    taskId,
    status: view.status,
    createdAt: view.createdAt,
    lastUpdatedAt: view.lastUpdatedAt,
    ttlMs: null,
    pollIntervalMs: TASK_POLL_INTERVAL_MS,
    ...(view.result !== undefined && {
      result: stampedResult('tools/call', view.result),
    }),
    ...(view.statusMessage !== undefined && {
      statusMessage: view.statusMessage,
    }),
  };
}

/**
 * The marker of a result's `_meta` (`SCRIPT_TASK_MARKER`), when it holds a
 * handle and a start as strings; read at run time, under the result's open
 * `_meta`.
 */
export function markerOf(result: Result): ScriptTaskMarker | undefined {
  const marker = result._meta?.[SCRIPT_TASK_MARKER];
  if (typeof marker !== 'object' || marker === null) return undefined;
  if (!('handle' in marker) || !('started_at' in marker)) return undefined;
  const { handle, started_at } = marker;
  return typeof handle === 'string' && typeof started_at === 'string'
    ? { handle, started_at }
    : undefined;
}

/**
 * `result` without the marker: the same object when it carries none;
 * else a copy whose `_meta` lost the marker, and lost `_meta` itself when
 * nothing else is in it.
 */
export function withoutMarker(result: Result): Result {
  const meta = result._meta;
  if (meta === undefined || !(SCRIPT_TASK_MARKER in meta)) return result;
  const { [SCRIPT_TASK_MARKER]: _marker, ...kept } = meta;
  const { _meta: _all, ...rest } = result;
  return Object.keys(kept).length === 0 ? rest : { ...rest, _meta: kept };
}

/** The task methods answered on the modern era. */
export const TASK_METHODS: ReadonlySet<string> = new Set([
  'tasks/get',
  'tasks/cancel',
  'tasks/update',
]);

/** The answer to `tasks/cancel` and `tasks/update`: an empty ack. */
const TASK_ACK = { resultType: 'complete' } as const;

/**
 * The answer to a `tasks/*` (`method`, its raw `params.taskId`) from an
 * instance's tasks: a task not available — unknown, another session's, no
 * tasks to ask, no string `taskId` — is `TASK_NOT_FOUND`, all alike; a
 * store that failed, `TASK_UNREADABLE`, in fixed words.
 */
export async function taskAnswer(
  method: string,
  taskId: unknown,
  tasks: ScriptRunTasks | undefined,
): Promise<
  { readonly result: Result } | { readonly error: JSONRPCError['error'] }
> {
  if (typeof taskId !== 'string' || tasks === undefined) {
    return { error: TASK_NOT_FOUND };
  }
  let result: Result | undefined;
  try {
    if (method === 'tasks/cancel') {
      result =
        (await tasks.cancel(taskId)) === undefined ? undefined : TASK_ACK;
    } else {
      const view = await tasks.get(taskId);
      result =
        view === undefined
          ? undefined
          : method === 'tasks/get'
            ? taskGetResult(taskId, view)
            : TASK_ACK;
    }
  } catch {
    return { error: TASK_UNREADABLE };
  }
  return result === undefined ? { error: TASK_NOT_FOUND } : { result };
}

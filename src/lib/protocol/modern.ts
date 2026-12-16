/**
 * The MCP protocol era 2026-07-28 (spec §1, §2): its wire constants, the
 * readers of what a request's `_meta` claims, and what an instance states
 * of itself for `server/discover` (`ServerDiscovery`). The host's shim
 * (server-runtime's `ModernEraShim`) answers that era from these; the
 * instance itself serves every era through the SDK as before.
 *
 * A `_meta` comes from outside the type system (a raw JSON-RPC message):
 * every property is read with `readSafely`, so a throwing getter or a
 * Proxy reads as absent.
 */
import type {
  Implementation,
  ServerCapabilities,
} from '@modelcontextprotocol/sdk/types.js';
import { readSafely } from '../readSafely.js';

/** The protocol version of the modern era. */
export const MODERN_PROTOCOL_VERSION = '2026-07-28';
/** The `_meta` key a modern request states its protocol version under. */
export const PROTOCOL_VERSION_META = 'io.modelcontextprotocol/protocolVersion';
/** The `_meta` key a modern request states its client capabilities under. */
export const CLIENT_CAPABILITIES_META =
  'io.modelcontextprotocol/clientCapabilities';
/** The `_meta` key `server/discover` states the server's identity under. */
export const SERVER_INFO_META = 'io.modelcontextprotocol/serverInfo';
/** The id of the MCP Tasks extension. */
export const TASKS_EXTENSION = 'io.modelcontextprotocol/tasks';

/** The era a connection (stdio) or a request (HTTP) is served in. */
export type ProtocolEra = 'legacy' | 'modern';
/**
 * The launcher's `--protocol`: `auto` serves the modern era to a client
 * that asks for it and every earlier one as before; `legacy` only the
 * earlier ones.
 */
export type ProtocolOption = 'auto' | 'legacy';

/** `params._meta[PROTOCOL_VERSION_META]` when it is a string; read with readSafely. */
export function claimedVersion(params: unknown): string | undefined {
  const version = readSafely(
    readSafely(params, '_meta'),
    PROTOCOL_VERSION_META,
  );
  return typeof version === 'string' ? version : undefined;
}

/** The list changes one `subscriptions/listen` asks for, or is honored for. */
export interface ListenFilter {
  toolsListChanged?: true;
  promptsListChanged?: true;
  resourcesListChanged?: true;
}

/**
 * The filter a `subscriptions/listen` asks for: each list change whose
 * `params.notifications[field]` is `true`; `undefined` when
 * `params.notifications`, which the request requires, is not an object.
 * Read with readSafely.
 */
export function requestedListenFilter(
  params: unknown,
): ListenFilter | undefined {
  const notifications = readSafely(params, 'notifications');
  if (typeof notifications !== 'object' || notifications === null) {
    return undefined;
  }
  const filter: ListenFilter = {};
  if (readSafely(notifications, 'toolsListChanged') === true)
    filter.toolsListChanged = true;
  if (readSafely(notifications, 'promptsListChanged') === true)
    filter.promptsListChanged = true;
  if (readSafely(notifications, 'resourcesListChanged') === true)
    filter.resourcesListChanged = true;
  return filter;
}

/** Whether meta[CLIENT_CAPABILITIES_META].extensions[TASKS_EXTENSION] is present; read with readSafely. */
export function namesTasksExtension(meta: unknown): boolean {
  const extensions = readSafely(
    readSafely(meta, CLIENT_CAPABILITIES_META),
    'extensions',
  );
  return readSafely(extensions, TASKS_EXTENSION) !== undefined;
}

/**
 * What an instance states of itself for `server/discover`: what the legacy
 * `initialize` answers — its identity, its instructions and the
 * capabilities the SDK registered for its tools, prompts and resources.
 */
export interface ServerDiscovery {
  readonly serverInfo: Implementation;
  readonly instructions: string | undefined;
  readonly capabilities: ServerCapabilities;
}

/**
 * The tools a modern request may run as a task (spec §4, §7.3): one script
 * run each. `RunScripts` / `HandlerScriptRuns` never become tasks.
 */
export const TASK_TOOLS: ReadonlySet<string> = new Set([
  'RunScript',
  'HandlerScriptRun',
]);

/**
 * The server-private `_meta` key of a tool answer that started a run as a
 * task (spec §4): the host's shim reads it, answers the task, and strips
 * it from every answer — it never reaches a client.
 */
export const SCRIPT_TASK_MARKER = 'mcp-abap-adt/script-task';

/** What the marker carries: the run's handle (the task id) and its start. */
export interface ScriptTaskMarker {
  readonly handle: string;
  readonly started_at: string;
}

/**
 * The `_meta` of an answer that started a run as a task: a type literal, so
 * it fits the SDK result's open `_meta`.
 */
export type ScriptTaskMeta = {
  readonly [SCRIPT_TASK_MARKER]: ScriptTaskMarker;
};

/** The poll interval a task answer asks the client for (`pollIntervalMs`). */
export const TASK_POLL_INTERVAL_MS = 10_000;

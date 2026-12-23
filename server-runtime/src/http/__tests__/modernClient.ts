/**
 * A raw client of the 2026-07-28 Streamable HTTP binding for the HTTP
 * suites: modern request bodies (the `_meta` envelope) and the binding's
 * headers, posted with `fetch`, answered as status and text.
 */
import {
  CLIENT_CAPABILITIES_META,
  PROTOCOL_VERSION_META,
} from '@mcp-abap-adt/lib/embeddable';

export const MODERN = '2026-07-28';

/** The MCP Tasks extension's id, as a client lists it (the server serves no task). */
export const TASKS_EXTENSION = 'io.modelcontextprotocol/tasks';

/**
 * A modern request's `_meta`, listing the tasks extension in its client
 * capabilities or not (a client may list it on every request).
 */
export function modernMeta(withTasks = false, version = MODERN) {
  return {
    [PROTOCOL_VERSION_META]: version,
    'io.modelcontextprotocol/clientInfo': {
      name: 'http-binding',
      version: '0',
    },
    [CLIENT_CAPABILITIES_META]: withTasks
      ? { extensions: { [TASKS_EXTENSION]: {} } }
      : {},
  };
}

/** The binding's headers of a modern request of `method` (and `name`, for the methods that name one). */
export function modernHeaders(
  method: string,
  name?: string,
): Record<string, string> {
  return {
    'mcp-protocol-version': MODERN,
    'mcp-method': method,
    ...(name !== undefined && { 'mcp-name': name }),
  };
}

export interface Posted {
  readonly status: number;
  readonly text: string;
}

/** One POST of `body` (serialised as given) to `url`. */
export async function post(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Posted> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
}

/** A posted answer's JSON. */
export function jsonOfPosted(posted: Posted): Record<string, unknown> {
  const parsed: unknown = JSON.parse(posted.text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`not a JSON object: ${posted.text}`);
  }
  return Object.fromEntries(Object.entries(parsed));
}

/** A posted answer's `result`, or a failure naming what came instead. */
export function resultOfPosted(posted: Posted): Record<string, unknown> {
  const result = jsonOfPosted(posted).result;
  if (typeof result !== 'object' || result === null || Array.isArray(result)) {
    throw new Error(`no result: ${posted.status} ${posted.text}`);
  }
  return Object.fromEntries(Object.entries(result));
}

/** A posted answer's `error`, or a failure naming what came instead. */
export function errorOfPosted(posted: Posted): Record<string, unknown> {
  const error = jsonOfPosted(posted).error;
  if (typeof error !== 'object' || error === null || Array.isArray(error)) {
    throw new Error(`no error: ${posted.status} ${posted.text}`);
  }
  return Object.fromEntries(Object.entries(error));
}

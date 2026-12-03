/**
 * The runner's wire (spec §3.4): JSON data messages between the server
 * (the parent) and the runner (this child), one in flight per direction at
 * a time. Every message is data from outside the type system and is read
 * as such on arrival; a malformed one ends the run `failed` with fixed
 * words.
 */

/** A value JSON represents as it is. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

/** A tool's MCP result, as the server's admission function answers it. */
export type McpResult = { readonly [key: string]: JsonValue } & {
  readonly content: JsonValue[];
  readonly isError?: boolean;
  readonly structuredContent?: { [key: string]: JsonValue };
};

/** Parent → child. */
export type ParentToChild =
  | { readonly type: 'start'; readonly script: string }
  | {
      readonly type: 'answer';
      readonly id: number;
      readonly result: McpResult;
    };

/** What a run's failure carries. */
export interface RunError {
  readonly message: string;
  readonly stack?: string;
}

/** Child → parent. */
export type ChildToParent =
  | { readonly type: 'ready' }
  | {
      readonly type: 'call';
      readonly id: number;
      readonly name: string;
      readonly args: JsonValue;
      readonly log: string[];
    }
  | {
      readonly type: 'done';
      readonly result?: JsonValue;
      readonly log: string[];
    }
  | {
      readonly type: 'failed';
      readonly error: RunError;
      readonly log: string[];
    };

/** The fixed words of a malformed message from the parent. */
export const MALFORMED_MESSAGE =
  'the script runner received a malformed message from the server';

/** The fixed words of a fault of the runner itself, outside the script. */
export const RUNNER_FAULT = 'the script runner failed outside the script';

/** The fixed words of a message the IPC channel could not carry. */
export const MESSAGE_NOT_SENT =
  'the script runner could not send its message to the server';

/** The fixed words of a QuickJS that could not be started. */
export const QUICKJS_NOT_STARTED = 'the script runner could not start QuickJS';

/** A plain object (not null, not an array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Exactly the keys `keys`, no other. */
function hasExactKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => key in value);
}

/**
 * A value of what JSON parsing yields, every number finite — checked
 * without recursion, so a message of any depth is read.
 */
function isJsonValue(value: unknown): value is JsonValue {
  const pending: unknown[] = [value];
  for (;;) {
    if (pending.length === 0) return true;
    const current = pending.pop();
    if (current === null) continue;
    switch (typeof current) {
      case 'boolean':
      case 'string':
        continue;
      case 'number':
        if (!Number.isFinite(current)) return false;
        continue;
      case 'object':
        for (const member of Array.isArray(current)
          ? current
          : Object.values(current)) {
          pending.push(member);
        }
        continue;
      default:
        return false;
    }
  }
}

/** An MCP result: `content` an array, `isError` a boolean, `structuredContent` an object. */
function isMcpResult(value: unknown): value is McpResult {
  if (!isRecord(value) || !isJsonValue(value)) return false;
  const { content, isError, structuredContent } = value;
  return (
    Array.isArray(content) &&
    (isError === undefined || typeof isError === 'boolean') &&
    (structuredContent === undefined || isRecord(structuredContent))
  );
}

/**
 * The parent's message `raw` as the wire states it, or `undefined` when it
 * is malformed: an unknown `type`, a missing or mistyped field, or any field
 * the message does not have.
 */
export function readParentMessage(raw: unknown): ParentToChild | undefined {
  if (!isRecord(raw)) return undefined;
  if (raw.type === 'start') {
    if (!hasExactKeys(raw, ['type', 'script'])) return undefined;
    return typeof raw.script === 'string'
      ? { type: 'start', script: raw.script }
      : undefined;
  }
  if (raw.type === 'answer') {
    if (!hasExactKeys(raw, ['type', 'id', 'result'])) return undefined;
    const { id } = raw;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) {
      return undefined;
    }
    const { result } = raw;
    return isMcpResult(result) ? { type: 'answer', id, result } : undefined;
  }
  return undefined;
}

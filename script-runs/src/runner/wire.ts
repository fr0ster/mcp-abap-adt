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

/** A JSON object: the script's `args`. */
export type JsonObject = { [key: string]: JsonValue };

/** Parent → child. */
export type ParentToChild =
  | {
      readonly type: 'start';
      readonly script: string;
      /** The program's global `args`; absent, `{}`. */
      readonly args?: JsonObject;
    }
  | {
      readonly type: 'answer';
      readonly id: number;
      readonly result: McpResult;
    };

/** What a run's failure carries. */
export type RunError = {
  readonly message: string;
  readonly stack?: string;
};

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
        {
          const members: readonly unknown[] = Array.isArray(current)
            ? current
            : Object.values(current);
          for (const member of members) pending.push(member);
        }
        continue;
      default:
        return false;
    }
  }
}

/** A JSON object: a plain object whose every member is a JSON value. */
function isJsonObject(value: unknown): value is JsonObject {
  return isRecord(value) && isJsonValue(value);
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
    const { script, args } = raw;
    if (typeof script !== 'string') return undefined;
    if (args === undefined) {
      return hasExactKeys(raw, ['type', 'script'])
        ? { type: 'start', script }
        : undefined;
    }
    return hasExactKeys(raw, ['type', 'script', 'args']) && isJsonObject(args)
      ? { type: 'start', script, args }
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

/** A positive safe integer: a call's id. */
function isCallId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** An array of strings: a message's log lines. */
function isLog(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((line: unknown) => typeof line === 'string')
  );
}

/**
 * A child's message `raw` as the wire states it, or `undefined` when it is
 * malformed. The runner reads with it what its worker posts as JSON text;
 * the server reads the child's messages with it.
 */
export function readChildMessage(raw: unknown): ChildToParent | undefined {
  if (!isRecord(raw)) return undefined;
  switch (raw.type) {
    case 'ready':
      return hasExactKeys(raw, ['type']) ? { type: 'ready' } : undefined;
    case 'call': {
      if (!hasExactKeys(raw, ['type', 'id', 'name', 'args', 'log'])) {
        return undefined;
      }
      const { id, name, args, log } = raw;
      return isCallId(id) &&
        typeof name === 'string' &&
        isJsonValue(args) &&
        isLog(log)
        ? { type: 'call', id, name, args, log }
        : undefined;
    }
    case 'done': {
      const { result, log } = raw;
      if (!isLog(log)) return undefined;
      if (result === undefined) {
        return hasExactKeys(raw, ['type', 'log'])
          ? { type: 'done', log }
          : undefined;
      }
      return hasExactKeys(raw, ['type', 'result', 'log']) && isJsonValue(result)
        ? { type: 'done', result, log }
        : undefined;
    }
    case 'failed': {
      if (!hasExactKeys(raw, ['type', 'error', 'log'])) return undefined;
      const { error, log } = raw;
      if (!isRecord(error) || !isLog(log)) return undefined;
      const { message, stack } = error;
      if (typeof message !== 'string') return undefined;
      if (stack === undefined) {
        return hasExactKeys(error, ['message'])
          ? { type: 'failed', error: { message }, log }
          : undefined;
      }
      return typeof stack === 'string' &&
        hasExactKeys(error, ['message', 'stack'])
        ? { type: 'failed', error: { message, stack }, log }
        : undefined;
    }
    default:
      return undefined;
  }
}

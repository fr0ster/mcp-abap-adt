/**
 * The runner's wire (spec §3.4): JSON data messages between the server
 * (the parent) and the runner (this child). The runner keeps up to the
 * start's `parallelCalls` calls in flight; each answer names its call by
 * `id`, in any order. Every message is data from outside the type system and is read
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
      /** How many calls the runner keeps in flight at once: a whole number, at least 1. */
      readonly parallelCalls: number;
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

/**
 * Why the runner failed outside the script (#478): one cause per class of
 * fault, so an operator can tell them apart in the server's log.
 * - `guest-host-exception`: an exception of the host in the worker;
 * - `quickjs-abort`: QuickJS aborted (a WebAssembly trap or abort);
 * - `worker-out-of-memory`: Node ended the worker out of memory;
 * - `worker-error`: another uncaught error of the worker;
 * - `worker-exit`: the worker exited;
 * - `ipc`: a message between the runner's two threads it could not read.
 */
export const RUNNER_FAULT_CAUSES = [
  'guest-host-exception',
  'quickjs-abort',
  'worker-out-of-memory',
  'worker-error',
  'worker-exit',
  'ipc',
] as const;

export type RunnerFaultCause = (typeof RUNNER_FAULT_CAUSES)[number];

/**
 * A runner fault's cause, on the `failed` message (`fault`): for the
 * server's log only, never the caller's.
 */
export type RunnerFault = {
  readonly cause: RunnerFaultCause;
  /** `worker-exit`: the worker's exit code. */
  readonly exit_code?: number;
  /** The class of what was thrown (`error.name`, else its `typeof`). */
  readonly error_class?: string;
};

/** Child → parent. */
export type ChildToParent =
  | { readonly type: 'ready' }
  | {
      readonly type: 'call';
      readonly id: number;
      readonly name: string;
      readonly args: JsonValue;
      /**
       * The session the call runs on: a whole number, at least 0 (the
       * script's `{ session }`, default 0). The range against the bound is
       * the server's.
       */
      readonly session: number;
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
      /** A fault of the runner itself: its cause. */
      readonly fault?: RunnerFault;
    };

/** The fixed words of a malformed message from the parent. */
export const MALFORMED_MESSAGE =
  'the script runner received a malformed message from the server';

/** The fixed words of a malformed third argument of `mcp.call`. */
export const CALL_OPTIONS_REFUSAL =
  "mcp.call's third argument must be an object { session: n } with n a whole number of at least 0";

/** The fixed words of a fault of the runner itself, outside the script. */
export const RUNNER_FAULT = 'the script runner failed outside the script';

/** The fixed words of a QuickJS that aborted. */
export const QUICKJS_ABORTED =
  'the script runner failed outside the script: QuickJS aborted';

/** The fixed words of a worker Node ended out of memory. */
export const WORKER_OUT_OF_MEMORY =
  'the script runner failed outside the script: its worker ran out of memory';

/** The fixed words of another uncaught error of the worker. */
export const WORKER_FAILED =
  'the script runner failed outside the script: its worker failed';

/** The fixed words of a worker that exited. */
export const WORKER_EXITED =
  'the script runner failed outside the script: its worker exited';

/** The fixed words of a message between the runner's threads it could not read. */
export const THREADS_MESSAGE_UNREAD =
  'the script runner failed outside the script: a message between its threads could not be read';

/** The fixed words of each cause: what the caller reads. */
export const RUNNER_FAULT_WORDS: { readonly [C in RunnerFaultCause]: string } =
  {
    'guest-host-exception': RUNNER_FAULT,
    'quickjs-abort': QUICKJS_ABORTED,
    'worker-out-of-memory': WORKER_OUT_OF_MEMORY,
    'worker-error': WORKER_FAILED,
    'worker-exit': WORKER_EXITED,
    ipc: THREADS_MESSAGE_UNREAD,
  };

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

/** A bound of calls in flight: a whole number, at least 1. */
function isBound(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

/**
 * The parent's message `raw` as the wire states it, or `undefined` when it
 * is malformed: an unknown `type`, a missing or mistyped field, or any field
 * the message does not have.
 */
export function readParentMessage(raw: unknown): ParentToChild | undefined {
  if (!isRecord(raw)) return undefined;
  if (raw.type === 'start') {
    const { script, args, parallelCalls } = raw;
    if (typeof script !== 'string' || !isBound(parallelCalls)) return undefined;
    if (args === undefined) {
      return hasExactKeys(raw, ['type', 'script', 'parallelCalls'])
        ? { type: 'start', script, parallelCalls }
        : undefined;
    }
    return hasExactKeys(raw, ['type', 'script', 'args', 'parallelCalls']) &&
      isJsonObject(args)
      ? { type: 'start', script, args, parallelCalls }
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

/** A call's session: a whole number, at least 0. */
export function isSession(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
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
      if (
        !hasExactKeys(raw, ['type', 'id', 'name', 'args', 'session', 'log'])
      ) {
        return undefined;
      }
      const { id, name, args, session, log } = raw;
      return isCallId(id) &&
        typeof name === 'string' &&
        isJsonValue(args) &&
        isSession(session) &&
        isLog(log)
        ? { type: 'call', id, name, args, session, log }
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
      const { error, log, fault } = raw;
      const keys =
        fault === undefined
          ? ['type', 'error', 'log']
          : ['type', 'error', 'log', 'fault'];
      if (!hasExactKeys(raw, keys)) return undefined;
      if (!isRecord(error) || !isLog(log)) return undefined;
      const read = fault === undefined ? undefined : readFault(fault);
      if (fault !== undefined && read === undefined) return undefined;
      const faultPart = read === undefined ? {} : { fault: read };
      const { message, stack } = error;
      if (typeof message !== 'string') return undefined;
      if (stack === undefined) {
        return hasExactKeys(error, ['message'])
          ? { type: 'failed', error: { message }, log, ...faultPart }
          : undefined;
      }
      return typeof stack === 'string' &&
        hasExactKeys(error, ['message', 'stack'])
        ? { type: 'failed', error: { message, stack }, log, ...faultPart }
        : undefined;
    }
    default:
      return undefined;
  }
}

/** A runner fault's cause. */
function isFaultCause(value: unknown): value is RunnerFaultCause {
  return RUNNER_FAULT_CAUSES.some((cause) => cause === value);
}

/**
 * A `failed` message's `fault` as the wire states it, or `undefined` when it
 * is malformed: `cause` one of the causes, `exit_code` a safe integer,
 * `error_class` a string, no other key.
 */
function readFault(raw: unknown): RunnerFault | undefined {
  if (!isRecord(raw)) return undefined;
  const { cause, exit_code, error_class } = raw;
  if (!isFaultCause(cause)) return undefined;
  const keys: string[] = ['cause'];
  let fault: RunnerFault = { cause };
  if (exit_code !== undefined) {
    if (typeof exit_code !== 'number' || !Number.isSafeInteger(exit_code)) {
      return undefined;
    }
    keys.push('exit_code');
    fault = { ...fault, exit_code };
  }
  if (error_class !== undefined) {
    if (typeof error_class !== 'string') return undefined;
    keys.push('error_class');
    fault = { ...fault, error_class };
  }
  return hasExactKeys(raw, keys) ? fault : undefined;
}

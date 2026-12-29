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

/** What `mcp.rfc` tells a script: an RFC connection, and the allowed function modules. */
export type RfcStatus = {
  readonly connected: boolean;
  readonly modules: string[];
};

/**
 * What `mcp.temporaryObjects` tells a script: whether the server lets its
 * runs create temporary objects (`--allow-workaround`), the package
 * they go to and the prefix their names start with; where it allows none,
 * `refused` says why — `abap-cloud` (no local package, whatever the
 * permission) or `no-permission` (no `--allow-workaround`).
 */
export type TemporaryObjectsStatus = {
  readonly allowed: boolean;
  readonly package: string;
  readonly prefix: string;
  readonly refused?: 'abap-cloud' | 'no-permission';
};

/** `mcp.temporaryObjects` where the start states none: no temporary object is allowed. */
export const NO_TEMPORARY_OBJECTS: TemporaryObjectsStatus = {
  allowed: false,
  package: '',
  prefix: '',
};

/**
 * The answer to an `rfc` call: its outputs (JSON, a binary field as
 * `{ "$base64": text }`), or its failure — `reason` and `message` always,
 * the RFC error's fields where it had them. The guest rejects the call with
 * an `Error` carrying the failure's members.
 */
export type RfcAnswer =
  | { readonly outputs: JsonObject }
  | {
      readonly error: JsonObject & {
        readonly reason: string;
        readonly message: string;
      };
    };

/** Parent → child. */
export type ParentToChild =
  | {
      readonly type: 'start';
      readonly script: string;
      /** The program's global `args`; absent, `{}`. */
      readonly args?: JsonObject;
      /** How many calls the runner keeps in flight at once: a whole number, at least 1. */
      readonly parallelCalls: number;
      /** What `mcp.rfc` tells the script; absent, no RFC connection and no module allowed. */
      readonly rfc?: RfcStatus;
      /** What `mcp.temporaryObjects` tells the script; absent, none allowed. */
      readonly temporaryObjects?: TemporaryObjectsStatus;
      /** What `mcp.writes` tells the script: whether the server's set writes; absent, `false`. */
      readonly writes?: boolean;
      /**
       * What `mcp.capabilities()` answers: the capability map of the system
       * the run's calls reach, each capability's reading; absent, `{}`.
       */
      readonly capabilities?: JsonObject;
    }
  | {
      readonly type: 'answer';
      readonly id: number;
      readonly result: McpResult;
    }
  | {
      readonly type: 'rfc-answer';
      readonly id: number;
      readonly answer: RfcAnswer;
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
      /** `mcp.rfcCall(module, parameters)`: numbered and bound as the calls are. */
      readonly type: 'rfc';
      readonly id: number;
      readonly module: string;
      readonly parameters: JsonObject;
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

/** The fixed words of a malformed first argument of `mcp.rfcCall`. */
export const RFC_MODULE_REFUSAL =
  "mcp.rfcCall's first argument must be the function module's name, a string";

/** The fixed words of a malformed second argument of `mcp.rfcCall`. */
export const RFC_PARAMETERS_REFUSAL =
  "mcp.rfcCall's second argument must be a JSON object of the module's parameters";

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

/** What `mcp.rfc` tells: `connected` a boolean, `modules` strings, no other key. */
function isRfcStatus(value: unknown): value is RfcStatus {
  if (!isRecord(value) || !hasExactKeys(value, ['connected', 'modules'])) {
    return false;
  }
  const { connected, modules } = value;
  return (
    typeof connected === 'boolean' &&
    Array.isArray(modules) &&
    modules.every((name: unknown) => typeof name === 'string')
  );
}

/**
 * What `mcp.temporaryObjects` tells: `allowed` a boolean, `package` and
 * `prefix` strings, and, where none is allowed, `refused` one of its two
 * reasons; no other key.
 */
function isTemporaryObjectsStatus(
  value: unknown,
): value is TemporaryObjectsStatus {
  if (!isRecord(value)) return false;
  const withReason = hasExactKeys(value, [
    'allowed',
    'package',
    'prefix',
    'refused',
  ]);
  if (!withReason && !hasExactKeys(value, ['allowed', 'package', 'prefix'])) {
    return false;
  }
  return (
    typeof value.allowed === 'boolean' &&
    typeof value.package === 'string' &&
    typeof value.prefix === 'string' &&
    (!withReason ||
      (value.allowed === false &&
        (value.refused === 'abap-cloud' || value.refused === 'no-permission')))
  );
}

/** An `rfc` call's answer: `{ outputs }` a JSON object, or `{ error }` one with a string `reason` and `message`. */
function isRfcAnswer(value: unknown): value is RfcAnswer {
  if (!isRecord(value)) return false;
  if (hasExactKeys(value, ['outputs'])) return isJsonObject(value.outputs);
  if (!hasExactKeys(value, ['error'])) return false;
  const { error } = value;
  return (
    isJsonObject(error) &&
    typeof error.reason === 'string' &&
    typeof error.message === 'string'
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
    const {
      script,
      args,
      parallelCalls,
      rfc,
      temporaryObjects,
      writes,
      capabilities,
    } = raw;
    if (
      typeof script !== 'string' ||
      !isBound(parallelCalls) ||
      (rfc !== undefined && !isRfcStatus(rfc)) ||
      (temporaryObjects !== undefined &&
        !isTemporaryObjectsStatus(temporaryObjects)) ||
      (writes !== undefined && typeof writes !== 'boolean') ||
      (capabilities !== undefined && !isJsonObject(capabilities))
    ) {
      return undefined;
    }
    const keys = [
      'type',
      'script',
      'parallelCalls',
      ...(args === undefined ? [] : ['args']),
      ...(rfc === undefined ? [] : ['rfc']),
      ...(temporaryObjects === undefined ? [] : ['temporaryObjects']),
      ...(writes === undefined ? [] : ['writes']),
      ...(capabilities === undefined ? [] : ['capabilities']),
    ];
    if (!hasExactKeys(raw, keys)) return undefined;
    if (args !== undefined && !isJsonObject(args)) return undefined;
    return {
      type: 'start',
      script,
      ...(args === undefined ? {} : { args }),
      parallelCalls,
      ...(rfc === undefined ? {} : { rfc }),
      ...(temporaryObjects === undefined ? {} : { temporaryObjects }),
      ...(writes === undefined ? {} : { writes }),
      ...(capabilities === undefined ? {} : { capabilities }),
    };
  }
  if (raw.type === 'rfc-answer') {
    if (!hasExactKeys(raw, ['type', 'id', 'answer'])) return undefined;
    const { id, answer } = raw;
    return isCallId(id) && isRfcAnswer(answer)
      ? { type: 'rfc-answer', id, answer }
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
    case 'rfc': {
      if (!hasExactKeys(raw, ['type', 'id', 'module', 'parameters', 'log'])) {
        return undefined;
      }
      const { id, module, parameters, log } = raw;
      return isCallId(id) &&
        typeof module === 'string' &&
        isJsonObject(parameters) &&
        isLog(log)
        ? { type: 'rfc', id, module, parameters, log }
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

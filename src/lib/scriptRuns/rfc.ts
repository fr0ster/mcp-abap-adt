/**
 * A script run's RFC calls (`mcp.rfcCall`, `mcp.rfc`): a remote-enabled
 * function module called on the run's own RFC destination, beside the
 * tools, never through them — no tool, nothing in a tool list.
 *
 * - **The bound is the operator's allow list**: exact function module names
 *   (`rfc.allow` in the config file; the lib's `rfcModules` on
 *   `ScriptRunOwner`). No list, or a module not on it: nothing is called.
 *   No deny list, no read or write sets: the server cannot tell what a
 *   module does, so a module that writes is simply not put on the list.
 * - **The run's destination decides whether RFC is there**: its main
 *   connection must be one the server built (`siblingRecordOf`) for an RFC
 *   destination, or for an HTTP one that states an RFC address for its
 *   scripts (`scriptRfc`; its ADT requests stay on HTTP); that address and
 *   the destination's credential open the conversation. Any other — HTTP
 *   alone, an embedder's own — answers `rfc_not_connected`.
 * - **One conversation per run**, opened at its first call with the
 *   destination's credential (`establish` writes the logon parameters),
 *   separate from the run's ADT sessions and their locks, its calls one at
 *   a time in the order made, closed when the run ends — on a stop and a
 *   failure too. No timer, no retry.
 * - **Cancelling**: a call not yet sent is not sent (`rfc_cancelled`); one
 *   running finishes on SAP, its answer dropped by the run, and the close
 *   waits for it.
 * - **Values**: the outputs come back as JSON; a binary field (a `Buffer`)
 *   is `{ "$base64": "<text>" }` both ways. An ABAP exception or an RFC error
 *   answers its key, message class, number, type, text and variables.
 *   Nothing of the logon — its parameters, what a failed logon said —
 *   reaches an answer or a log line.
 */
import { authError, OK } from '@mcp-abap-adt/auth-errors';
import {
  type IRfcConversation,
  rfcConversationFrom,
  type SapRfcConfig,
} from '@mcp-abap-adt/connection';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import type { ConnectionContext } from '../../embeddable/ConnectionContext';
import { type ConnectionRecord, siblingRecordOf } from '../connectionFactory';
import type { JsonObject, JsonValue } from '../json';
import { parseScriptHeader } from '../scriptHeader/header';
import { isRfcModuleName } from './rfcModuleName';
import { rfcCallLines } from './rfcWireLines';

export { isRfcModuleName };

/** The member a script marks a binary value with: `{ "$base64": "<text>" }`. */
export const BASE64_MARK = '$base64';

/** What `mcp.rfc` tells a script before it calls. */
export interface RfcStatus {
  /** Whether the run's destination states an RFC address: a call can reach SAP. */
  readonly connected: boolean;
  /** The function modules the operator allows, in the list's order. */
  readonly modules: readonly string[];
}

/** Why an RFC call answered no outputs. */
export type RfcRefusalReason =
  | 'rfc_not_connected'
  | 'rfc_allow_list_empty'
  | 'rfc_module_not_allowed'
  | 'rfc_parameters_invalid'
  | 'rfc_cancelled'
  | 'rfc_logon_failed'
  | 'rfc_call_failed'
  | 'rfc_reply_unreadable'
  | 'rfc_conversation_closed';

/** An RFC call's failure, as the script's error carries it. */
export interface RfcFailure {
  readonly reason: RfcRefusalReason;
  /** In words: why, or the text SAP or the RFC library gave. */
  readonly message: string;
  /** The RFC library's key (`RFC_ABAP_EXCEPTION`, an exception's name, …). */
  readonly key?: string;
  readonly group?: number;
  readonly code?: number;
  readonly codeString?: string;
  /** The ABAP message's class, type, number and variables, where SAP sent one. */
  readonly messageClass?: string;
  readonly messageType?: string;
  readonly messageNumber?: string;
  readonly messageVariables?: readonly string[];
}

/** An RFC call's answer: its outputs as JSON, or its failure. */
export type RfcAnswer =
  | { readonly outputs: JsonObject }
  | { readonly error: RfcFailure };

/** Opens the run's conversation, logged on; may reject. */
export type RfcOpener = () => Promise<IRfcConversation>;

/** The fixed words of each refusal the server makes itself. */
const WORDS: { readonly [R in RfcRefusalReason]: string } = {
  rfc_not_connected:
    "rfc_not_connected: the run's destination states no RFC address (SAP_ASHOST and SAP_SYSNR, or SAP_MSHOST), which mcp.rfcCall needs",
  rfc_allow_list_empty:
    'rfc_allow_list_empty: no RFC allow list is configured (rfc.allow in the config file), so no function module is called',
  rfc_module_not_allowed:
    "rfc_module_not_allowed: the function module is not on the operator's RFC allow list (rfc.allow in the config file)",
  rfc_parameters_invalid:
    'rfc_parameters_invalid: a { "$base64": … } value must hold exactly that member, a string in standard padded base64',
  rfc_cancelled: 'rfc_cancelled: the run ended before the call was sent',
  rfc_logon_failed:
    "rfc_logon_failed: the RFC logon with the destination's credential failed",
  rfc_call_failed: 'rfc_call_failed: the function module call failed',
  rfc_reply_unreadable:
    'rfc_reply_unreadable: the function module answered a value that cannot be read as JSON',
  rfc_conversation_closed:
    "rfc_conversation_closed: the run's RFC conversation ended; no further call is sent",
};

/** A refusal of the server's own, in its fixed words. */
export function rfcRefusal(reason: RfcRefusalReason): RfcAnswer {
  return { error: { reason, message: WORDS[reason] } };
}

/**
 * The opener of `connection`'s destination, where the server built that
 * connection (its factory record) for an RFC destination, or for an HTTP one
 * that states an RFC address for its scripts; `undefined` for any other. The one test of "RFC is there": a run opens its conversation
 * by it, and an instance lists `@rfc` scripts by it (`rfcConnectionTypeOf`).
 */
export function rfcOpenerOf(
  connection: IAbapConnection,
): RfcOpener | undefined {
  const record = siblingRecordOf(connection);
  if (record === undefined) return undefined;
  const settings =
    record.settings.connectionType === 'rfc'
      ? record.settings
      : record.scriptRfc;
  return settings === undefined ? undefined : () => openWith(record, settings);
}

/**
 * The transport an instance's runs get RFC by, for its listing — the run's
 * own test (`rfcOpenerOf`) applied before any run: a built source's
 * connections are built by the factory from the settings it resolves, so
 * its statement (`scriptRfc`, `connectionType`), else the host's (`stated`), is what
 * the record will hold; an injected connection is `rfc` only when the
 * factory built it for an RFC destination, whatever its `getConfig()`
 * says. `undefined`: no context, nothing stated.
 */
export function rfcConnectionTypeOf(
  context: ConnectionContext | null,
  stated: 'http' | 'rfc' | undefined,
): 'http' | 'rfc' | undefined {
  if (context === null) return stated;
  if (context.kind === 'built') {
    return context.source.scriptRfc === true
      ? 'rfc'
      : (context.source.connectionType ?? stated);
  }
  return rfcOpenerOf(context.connection) !== undefined ? 'rfc' : 'http';
}

/** Logs on with the record's credential and opens a conversation over its settings. */
async function openWith(
  record: ConnectionRecord,
  settings: SapRfcConfig,
): Promise<IRfcConversation> {
  // The destination's credential writes its logon parameters; they go
  // nowhere but the conversation's factory.
  const logon: Record<string, string> = {};
  const outcome = await record.credential.provider.establish({
    tlsMaterial: () => ({
      ok: false,
      refusal: authError['logon-target']({
        wire: 'rfc',
        refused: 'tls-material',
      }),
    }),
    logonParameters: (parameters) => {
      Object.assign(logon, parameters);
      return OK;
    },
  });
  if (!outcome.ok || Object.keys(logon).length === 0) {
    throw new Error(WORDS.rfc_logon_failed);
  }
  const conversation = rfcConversationFrom(settings)(logon);
  await conversation.open();
  return conversation;
}

/** `value`'s member `key` when `value` is an object, read without trusting it. */
function memberOf(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    return Reflect.get(value, key);
  } catch {
    return undefined;
  }
}

function stringMember(value: unknown, key: string): string | undefined {
  const member = memberOf(value, key);
  return typeof member === 'string' ? member : undefined;
}

function integerMember(value: unknown, key: string): number | undefined {
  const member = memberOf(value, key);
  return typeof member === 'number' && Number.isSafeInteger(member)
    ? member
    : undefined;
}

/**
 * What an RFC error says (`@mcp-abap-adt/sap-rfc-lite`'s `RfcError`, data
 * from outside the type system): its key, group, code, text and, for an
 * ABAP error, the message's class, type, number and variables. `withText`
 * `false` (a failed logon) keeps the fixed words, never the library's text.
 */
export function rfcFailureOf(
  thrown: unknown,
  reason: 'rfc_call_failed' | 'rfc_logon_failed',
  withText: boolean,
): RfcFailure {
  const text = withText ? stringMember(thrown, 'message') : undefined;
  const key = stringMember(thrown, 'key');
  const group = integerMember(thrown, 'group');
  const code = integerMember(thrown, 'code');
  const codeString = stringMember(thrown, 'codeString');
  const messageClass = stringMember(thrown, 'abapMsgClass');
  const messageType = stringMember(thrown, 'abapMsgType');
  const messageNumber = stringMember(thrown, 'abapMsgNumber');
  const variables = ['abapMsgV1', 'abapMsgV2', 'abapMsgV3', 'abapMsgV4'].map(
    (name) => stringMember(thrown, name),
  );
  const messageVariables = variables.every((each) => each !== undefined)
    ? variables.map((each) => each ?? '')
    : undefined;
  return {
    reason,
    message:
      text !== undefined && text !== ''
        ? `${WORDS[reason]}: ${text}`
        : WORDS[reason],
    ...(key !== undefined ? { key } : {}),
    ...(group !== undefined ? { group } : {}),
    ...(code !== undefined ? { code } : {}),
    ...(codeString !== undefined ? { codeString } : {}),
    ...(withText && messageClass !== undefined ? { messageClass } : {}),
    ...(withText && messageType !== undefined ? { messageType } : {}),
    ...(withText && messageNumber !== undefined ? { messageNumber } : {}),
    ...(withText && messageVariables !== undefined ? { messageVariables } : {}),
  };
}

/** `text` as standard padded base64 that decodes and encodes back to itself; else `undefined`. */
function base64Bytes(text: string): Buffer | undefined {
  const bytes = Buffer.from(text, 'base64');
  return bytes.toString('base64') === text ? bytes : undefined;
}

/** The SDK's input of one JSON value: a `{ "$base64" }` object becomes its bytes. */
type RfcInput =
  | string
  | number
  | boolean
  | null
  | Buffer
  | RfcInput[]
  | { [key: string]: RfcInput };

/**
 * The parameters a script sent, for the SDK: each `{ "$base64": text }`
 * becomes its bytes; `undefined` when such an object carries another member
 * or text that is not standard padded base64. Iterative over a stack of
 * work items, so a value of any depth is read.
 */
export function rfcInputOf(
  parameters: JsonObject,
): { [key: string]: RfcInput } | undefined {
  const convert = (value: JsonValue): RfcInput | undefined => {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) {
      const items: RfcInput[] = [];
      for (const item of value) {
        const converted = convert(item);
        if (converted === undefined) return undefined;
        items.push(converted);
      }
      return items;
    }
    if (Object.hasOwn(value, BASE64_MARK)) {
      const text = value[BASE64_MARK];
      if (Object.keys(value).length !== 1 || typeof text !== 'string') {
        return undefined;
      }
      return base64Bytes(text);
    }
    const members: [string, RfcInput][] = [];
    for (const [key, member] of Object.entries(value)) {
      const converted = convert(member);
      if (converted === undefined) return undefined;
      members.push([key, converted]);
    }
    return Object.fromEntries(members);
  };
  const converted = convert(parameters);
  return converted !== null &&
    typeof converted === 'object' &&
    !Array.isArray(converted) &&
    !Buffer.isBuffer(converted)
    ? converted
    : undefined;
}

/**
 * The SDK's outputs (data from outside the type system) as JSON: strings and
 * finite numbers as they are, a `Buffer` as `{ "$base64": text }`, arrays
 * and plain objects member by member; `undefined` for anything else.
 */
export function rfcOutputOf(outputs: unknown): JsonObject | undefined {
  const convert = (value: unknown): JsonValue | undefined => {
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean'
    ) {
      return value;
    }
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : undefined;
    }
    if (Buffer.isBuffer(value)) {
      return { [BASE64_MARK]: value.toString('base64') };
    }
    if (Array.isArray(value)) {
      const items: JsonValue[] = [];
      for (const item of value) {
        const converted = convert(item);
        if (converted === undefined) return undefined;
        items.push(converted);
      }
      return items;
    }
    if (typeof value !== 'object') return undefined;
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return undefined;
    const members: [string, JsonValue][] = [];
    for (const [key, member] of Object.entries(value)) {
      const converted = convert(member);
      if (converted === undefined) return undefined;
      members.push([key, converted]);
    }
    return Object.fromEntries(members);
  };
  const converted = convert(outputs);
  return converted !== null &&
    converted !== undefined &&
    typeof converted === 'object' &&
    !Array.isArray(converted)
    ? converted
    : undefined;
}

/** The word after a module that says the module changes the system: `@rfc <MODULE> writes`. */
export const RFC_WRITES_WORD = 'writes';

/**
 * The function modules a script's typed header declares with `@rfc`:
 * `required` (`@rfc <MODULE>`) and `optional` (`@rfc [<MODULE>]`, the
 * script has another path); `writes`, those of either declared
 * `@rfc <MODULE> writes` (`@rfc [<MODULE>] writes`): the script's author
 * says the module changes the system. None for a script without a typed
 * header.
 */
export function declaredRfcModules(header: {
  readonly tags: readonly { readonly name: string; readonly text: string }[];
}): {
  readonly required: string[];
  readonly optional: string[];
  readonly writes: string[];
} {
  const required: string[] = [];
  const optional: string[] = [];
  const writes: string[] = [];
  const suffix = ` ${RFC_WRITES_WORD}`;
  for (const tag of header.tags) {
    if (tag.name !== 'rfc' || tag.text === '') continue;
    const writing = tag.text.endsWith(suffix);
    const text = writing ? tag.text.slice(0, -suffix.length).trim() : tag.text;
    let name: string;
    if (text.startsWith('[') && text.endsWith(']')) {
      name = text.slice(1, -1).trim();
      optional.push(name);
    } else {
      name = text;
      required.push(name);
    }
    if (writing) writes.push(name);
  }
  return { required, optional, writes };
}

/**
 * Why a run of `script` cannot start: its typed header declares `@rfc`
 * modules (required ones) and the run has no RFC connection, or some are not
 * on the allow list — in words naming what is missing; `undefined` when
 * nothing is missing or the script declares none.
 */
export function rfcStartRefusal(
  script: string,
  status: RfcStatus,
): string | undefined {
  const header = parseScriptHeader(script);
  if (header === undefined || 'problems' in header) return undefined;
  const { required } = declaredRfcModules(header);
  if (required.length === 0) return undefined;
  if (!status.connected) {
    return `rfc_not_connected: the script declares @rfc ${required.join(', ')}, and the run's destination states no RFC address; no script code ran`;
  }
  const missing = required.filter((name) => !status.modules.includes(name));
  if (missing.length === 0) return undefined;
  return `rfc_module_not_allowed: the script declares @rfc ${missing.join(', ')}, not on the operator's RFC allow list (rfc.allow in the config file); no script code ran`;
}

/**
 * A run's RFC: what `mcp.rfc` tells, the calls of `mcp.rfcCall` on one
 * conversation opened at the first, and its close at the run's end.
 */
export class RunRfc {
  /** The conversation, once its open began; settles to it or to the open's failure. */
  private opening: Promise<IRfcConversation> | undefined;
  /** The last call (or open) under way: the next one waits for it. */
  private tail: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(
    /** Opens the run's conversation; absent, the run has no RFC connection. */
    private readonly opener: RfcOpener | undefined,
    /** The operator's allow list. */
    private readonly allowed: readonly string[],
  ) {}

  /** What `mcp.rfc` tells the script. */
  status(): RfcStatus {
    return {
      connected: this.opener !== undefined,
      modules: [...this.allowed],
    };
  }

  /**
   * Calls `module` with `parameters`, after the calls made before it. The
   * allow list and the connection are checked first, nothing sent; a call
   * whose `signal` was aborted before its turn is not sent. Never rejects.
   */
  call(
    module: string,
    parameters: JsonObject,
    signal: AbortSignal,
  ): Promise<RfcAnswer> {
    if (this.opener === undefined) {
      return Promise.resolve(rfcRefusal('rfc_not_connected'));
    }
    if (this.allowed.length === 0) {
      return Promise.resolve(rfcRefusal('rfc_allow_list_empty'));
    }
    if (!this.allowed.includes(module)) {
      return Promise.resolve(rfcRefusal('rfc_module_not_allowed'));
    }
    const input = rfcInputOf(parameters);
    if (input === undefined) {
      return Promise.resolve(rfcRefusal('rfc_parameters_invalid'));
    }
    const opener = this.opener;
    const turn = this.tail.then(() =>
      this.send(opener, module, input, parameters, signal),
    );
    this.tail = turn.then(
      () => undefined,
      () => undefined,
    );
    return turn;
  }

  /** One call in its turn: the conversation opened at the first, then the call. */
  private async send(
    opener: RfcOpener,
    module: string,
    input: { [key: string]: RfcInput },
    /** As the script gave them: what the wire log shows (`rfcWireLines.ts`). */
    parameters: JsonObject,
    signal: AbortSignal,
  ): Promise<RfcAnswer> {
    if (signal.aborted) return rfcRefusal('rfc_cancelled');
    if (this.closed) return rfcRefusal('rfc_conversation_closed');
    this.opening ??= opener();
    let conversation: IRfcConversation;
    try {
      conversation = await this.opening;
    } catch (thrown) {
      return { error: rfcFailureOf(thrown, 'rfc_logon_failed', false) };
    }
    if (signal.aborted) return rfcRefusal('rfc_cancelled');
    // The call is an exchange of its own on the wire log: its request and
    // its answer, one prefix.
    const lines = rfcCallLines(this, module);
    lines.sent(parameters);
    const answer = await this.called(conversation, module, input);
    lines.answered(answer);
    return answer;
  }

  /** The conversation's answer to `module`, as the script gets it. */
  private async called(
    conversation: IRfcConversation,
    module: string,
    input: { [key: string]: RfcInput },
  ): Promise<RfcAnswer> {
    let outputs: unknown;
    try {
      outputs = await conversation.call(module, input);
    } catch (thrown) {
      return { error: rfcFailureOf(thrown, 'rfc_call_failed', true) };
    }
    const json = rfcOutputOf(outputs);
    return json === undefined
      ? rfcRefusal('rfc_reply_unreadable')
      : { outputs: json };
  }

  /**
   * Closes the conversation once the calls under way ended: no call is sent
   * after it. `true` when nothing was opened or the close completed;
   * `false` when the close failed.
   */
  async close(): Promise<boolean> {
    this.closed = true;
    await this.tail;
    const opening = this.opening;
    if (opening === undefined) return true;
    let conversation: IRfcConversation;
    try {
      conversation = await opening;
    } catch {
      // The open failed: nothing to close.
      return true;
    }
    if (!conversation.alive) return true;
    try {
      await conversation.close();
      return true;
    } catch {
      return false;
    }
  }
}

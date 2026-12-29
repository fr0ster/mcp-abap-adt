/**
 * What a wire line names besides its request: the connection, the exchange
 * and the tool call or script run that made it — so a reader pairs every
 * SAP request with its answer, and both with the call, exactly, never by
 * time or by order.
 *
 * - **the call scope**: the MCP `tools/call` a request serves, entered at
 *   the MCP boundary (`inToolCall`): its number in the process (`call`,
 *   unique across every client) and its JSON-RPC id (`rpc`, unique only
 *   within one client's session); inside a script run the run's handle and
 *   the script's call number (`inScriptRun`), with the call that started
 *   the run; a run's startup and cleanup as its phase (`inRunPhase`). Work
 *   outside any call (the keep-alive's tick) runs `outsideCalls`, so a
 *   timer armed inside a call is not named by it.
 * - **the exchange scope**: the one exchange the wire log is writing
 *   (`inExchange`), read by the connection's own debug lines
 *   (`connectorLogger`) so they name the exchange they belong to, and the
 *   requests sent for it so far (`countSends`).
 * - **the prefix** every line of an exchange carries, `wirePrefix`:
 *
 *   `conn=<id> x=<n> try=<k>|- rid=<id>|- call=<n>|- rpc=<id>|- run=<handle>|- run_call=<n>|- run_phase="start"|"cleanup"|-`
 *
 *   `conn` the connection's `sap-adt-connection-id` (read once, when the
 *   connection is first named), else a process-unique `w<k>`; `x` the
 *   exchange's number, one counter for the process; `try` the exchange's
 *   wire request under way (its k-th sent: the first attempt, a CSRF token
 *   fetch, a resend), `-` before the first; `rid` the
 *   `sap-adt-request-id` the caller's headers state, `-` when the
 *   connection mints it itself (it does so after the log's wrapper, and
 *   puts it on nothing it answers); `call` the `tools/call`'s number in the
 *   process and `rpc` its JSON-RPC id (a number bare, a string as a JSON
 *   string), `-` outside a call; `run` the script run's handle,
 *   `run_call` the script's call number and `run_phase` the run's own
 *   startup or cleanup, `-` outside a run. Every string is a JSON string.
 * - **one record, one line**: every line is written through `writeWireLine`,
 *   its line breaks, control characters and backslashes escaped (`oneLine`).
 *
 * Read only by the debug lines: nothing here reaches SAP.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';
import { child } from './thrownValue';

/** The call a run began in, or was stopped in: its number in the process and its JSON-RPC id. */
export interface WireCallOrigin {
  /** The `tools/call`'s number in the process, from 1: unique across every client. */
  readonly call: number | undefined;
  /** The `tools/call`'s JSON-RPC id, as its client sent it: unique only within that client's session. */
  readonly rpc: string | number | undefined;
}

/** The call a wire line was made in: a `tools/call`, a script run, both or neither. */
export interface WireCall extends WireCallOrigin {
  /** The script run's handle. */
  readonly run: string | undefined;
  /** The script's call number in its run (`mcp.call`'s id, from 1). */
  readonly runCall: number | undefined;
  /** A run's own work outside its script's calls: its startup or its cleanup. */
  readonly runPhase: 'start' | 'cleanup' | undefined;
}

const calls = new AsyncLocalStorage<WireCall>();

let callCount = 0;

/** Run `fn` as a `tools/call` of JSON-RPC id `rpc`, numbered anew in the process. */
export function inToolCall<T>(rpc: string | number, fn: () => T): T {
  callCount += 1;
  return calls.run(
    {
      call: callCount,
      rpc,
      run: undefined,
      runCall: undefined,
      runPhase: undefined,
    },
    fn,
  );
}

/** Run `fn` as call `runCall` of script run `run`, started by `origin`. */
export function inScriptRun<T>(
  origin: WireCallOrigin | undefined,
  run: string,
  runCall: number | undefined,
  fn: () => T,
): T {
  return calls.run(
    {
      call: origin?.call,
      rpc: origin?.rpc,
      run,
      runCall,
      runPhase: undefined,
    },
    fn,
  );
}

/**
 * Run `fn` as script run `run`'s own `phase` — its startup, in the call that
 * started it, or its cleanup, in the call that stopped it (`origin`) or,
 * ended by itself, the one that started it.
 */
export function inRunPhase<T>(
  origin: WireCallOrigin | undefined,
  run: string,
  phase: 'start' | 'cleanup',
  fn: () => T,
): T {
  return calls.run(
    {
      call: origin?.call,
      rpc: origin?.rpc,
      run,
      runCall: undefined,
      runPhase: phase,
    },
    fn,
  );
}

/** Run `fn` outside any call: what it sends is no call's. */
export function outsideCalls<T>(fn: () => T): T {
  return calls.exit(fn);
}

/** The call the current code runs in; `undefined` outside any. */
export function currentWireCall(): WireCall | undefined {
  return calls.getStore();
}

/** The `tools/call` the current code runs in, as a run records it; `undefined` outside any. */
export function currentCallOrigin(): WireCallOrigin | undefined {
  const current = calls.getStore();
  return current === undefined
    ? undefined
    : { call: current.call, rpc: current.rpc };
}

/** One exchange as its lines name it. */
export interface WireExchange extends WireExchangeFields {
  readonly connection: object;
}

/** What a line names of its exchange. */
export interface WireExchangeFields {
  readonly x: number;
  readonly rid: string | undefined;
  /**
   * The requests the connection has sent on the wire for the exchange so
   * far — its first attempt, each resend, a CSRF token fetch for it —;
   * counted by `countSends`, so a line of the exchange's k-th request
   * carries `try=k`. `0` before the first.
   */
  tries: number;
  /**
   * What each request sent for the exchange came back with — its answer, or
   * what it threw —, by its number (`countSends`): a value the exchange ends
   * with is named by the attempt that produced it (`attemptOf`).
   */
  readonly outcomes?: Array<{
    readonly attempt: number;
    readonly value: unknown;
  }>;
}

const exchanges = new AsyncLocalStorage<WireExchange>();

let exchangeCount = 0;

/** The next exchange number of the process. */
export function nextExchange(): number {
  exchangeCount += 1;
  return exchangeCount;
}

/** Run `fn` as `exchange`: the connection's own lines inside it name it. */
export function inExchange<T>(exchange: WireExchange, fn: () => T): T {
  return exchanges.run(exchange, fn);
}

/** The exchange of `connection` the current code runs in; `undefined` outside one. */
export function currentExchange(connection: object): WireExchange | undefined {
  const exchange = exchanges.getStore();
  return exchange?.connection === connection ? exchange : undefined;
}

const names = new WeakMap<object, string>();
let wrapperCount = 0;

/**
 * The connection's name on its wire lines, the same for its whole life:
 * its `sap-adt-connection-id` as it stated it when first named, else
 * `w<k>`, unique in the process.
 */
export function wireConnectionId(connection: IAbapConnection): string {
  const known = names.get(connection);
  if (known !== undefined) return known;
  const stated = connection.getSessionId();
  let name: string;
  if (stated !== null && stated !== '') {
    name = stated;
  } else {
    wrapperCount += 1;
    name = `w${wrapperCount}`;
  }
  names.set(connection, name);
  return name;
}

/**
 * The name on its wire lines of something that is no connection but carries
 * requests of its own (a script run's RFC conversation): `w<k>`, unique in
 * the process, the same for its whole life.
 */
export function wireOwnerName(owner: object): string {
  const known = names.get(owner);
  if (known !== undefined) return known;
  wrapperCount += 1;
  const name = `w${wrapperCount}`;
  names.set(owner, name);
  return name;
}

/** A value of the prefix: a string as JSON, a number bare, `-` when absent. */
function token(value: string | number | undefined): string {
  if (value === undefined) return '-';
  return typeof value === 'number' ? String(value) : JSON.stringify(value);
}

/**
 * The prefix of every line of one exchange (or, `exchange` absent, of a
 * connection's line outside one; `connection` absent, of a line the
 * connection wrote while it was being built).
 */
export function wirePrefix(
  connection: string | undefined,
  exchange: WireExchangeFields | undefined,
  call: WireCall | undefined = currentWireCall(),
): string {
  const tries = exchange?.tries;
  return [
    `conn=${token(connection)}`,
    `x=${token(exchange?.x)}`,
    `try=${token(tries === 0 ? undefined : tries)}`,
    `rid=${token(exchange?.rid)}`,
    `call=${token(call?.call)}`,
    `rpc=${token(call?.rpc)}`,
    `run=${token(call?.run)}`,
    `run_call=${token(call?.runCall)}`,
    `run_phase=${token(call?.runPhase)}`,
  ].join(' ');
}

/** The transports whose sends are counted already: each is wrapped once. */
const counted = new WeakSet<object>();

/**
 * Each request `transport` sends counted on the exchange of `owner` it is
 * sent in (`tries`): the connection's every attempt passes its transport's
 * `send` — the first, a CSRF token fetch, each resend after a CSRF refusal
 * or a renewed credential —, so a line written while the k-th is under way
 * names it `try=k`. Exact, because one exchange is sequential: its requests
 * are sent one after the other, in its own async context. What a send
 * resolves or rejects with is kept with its number (`outcomes`). A redirect
 * hop or a socket-level resend happens inside one send: one `try`. Nothing
 * of the request is read or changed. Installed once per transport.
 */
export function countSends<R, A>(
  owner: object,
  transport: { send(request: R): Promise<A> },
): void {
  if (counted.has(transport)) return;
  counted.add(transport);
  const send = transport.send.bind(transport);
  transport.send = async (request: R): Promise<A> => {
    const exchange = currentExchange(owner);
    if (exchange === undefined) return send(request);
    exchange.tries += 1;
    const attempt = exchange.tries;
    try {
      const answer = await send(request);
      exchange.outcomes?.push({ attempt, value: answer });
      return answer;
    } catch (thrown) {
      exchange.outcomes?.push({ attempt, value: thrown });
      throw thrown;
    }
  };
}

/**
 * The attempt of `exchange` that produced `value` — the very object one of
 * its sends answered or threw, or one carrying that send's very `response`
 * —; `undefined` when none did (the connection refused before sending, or
 * made a value of its own).
 */
export function attemptOf(
  exchange: WireExchangeFields,
  value: unknown,
): number | undefined {
  const response = responseOf(value);
  for (const outcome of exchange.outcomes ?? []) {
    if (outcome.value === value) return outcome.attempt;
    if (response !== undefined && responseOf(outcome.value) === response)
      return outcome.attempt;
  }
  return undefined;
}

/** A thrown value's `response` object, by identity; `undefined` for anything else. */
function responseOf(value: unknown): object | undefined {
  const response = child(value, 'response');
  return typeof response === 'object' && response !== null
    ? response
    : undefined;
}

/**
 * One record, one line: a line's text with every line break and other
 * control character written as an escape — `\n`, `\r`, `\t`, else
 * `\uXXXX` (C0, DEL, C1, U+2028, U+2029, and a lone UTF-16 surrogate — a
 * pair a limit cut in two, which stderr would turn into U+FFFD) —, and every backslash as `\\`,
 * so a payload holding a newline never starts a line without the prefix,
 * and a literal backslash-n never reads as one. Reversible: undo the escapes
 * once and the text is as it was — a JSON part then parses as written.
 */
export function oneLine(text: string): string {
  let out = '';
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code === 0x5c) out += '\\\\';
    else if (code >= 0xd800 && code <= 0xdfff)
      // A lone surrogate (a pair cut by a limit): written would be U+FFFD.
      out += `\\u${code.toString(16)}`;
    else if (code === 0x0a) out += '\\n';
    else if (code === 0x0d) out += '\\r';
    else if (code === 0x09) out += '\\t';
    else if (
      code < 0x20 ||
      (code >= 0x7f && code <= 0x9f) ||
      code === 0x2028 ||
      code === 0x2029
    ) {
      out += `\\u${code.toString(16).padStart(4, '0')}`;
    } else out += character;
  }
  return out;
}

/** A wire line on stderr: its text on one line (`oneLine`), then the line's end. */
export function writeWireLine(text: string): void {
  process.stderr.write(`${oneLine(text)}\n`);
}

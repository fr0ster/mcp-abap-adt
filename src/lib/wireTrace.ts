/**
 * What a wire line names besides its request: the connection, the exchange
 * and the tool call or script run that made it — so a reader pairs every
 * SAP request with its answer, and both with the call, exactly, never by
 * time or by order.
 *
 * - **the call scope**: the MCP `tools/call` a request serves (its
 *   JSON-RPC id, entered at the MCP boundary, `inToolCall`), and inside a
 *   script run the run's handle and the script's call number
 *   (`inScriptRun`), with the call that started the run. Work outside any
 *   call (the keep-alive's tick) runs `outsideCalls`, so a timer armed
 *   inside a call is not named by it.
 * - **the exchange scope**: the one exchange the wire log is writing
 *   (`inExchange`), read by the connection's own debug lines
 *   (`connectorLogger`) so they name the exchange they belong to.
 * - **the prefix** every line of an exchange carries, `wirePrefix`:
 *
 *   `conn=<id> x=<n> rid=<id>|- call=<id>|- run=<handle>|- run_call=<n>|-`
 *
 *   `conn` the connection's `sap-adt-connection-id` (read once, when the
 *   connection is first named), else a process-unique `w<k>`; `x` the
 *   exchange's number, one counter for the process; `rid` the
 *   `sap-adt-request-id` the caller's headers state, `-` when the
 *   connection mints it itself (it does so after the log's wrapper, and
 *   puts it on nothing it answers); `call` the `tools/call` JSON-RPC id
 *   (a number bare, a string as a JSON string), `-` outside a call;
 *   `run` the script run's handle and `run_call` the script's call
 *   number, `-` outside a run. Every string is a JSON string.
 *
 * Read only by the debug lines: nothing here reaches SAP.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { IAbapConnection } from '@mcp-abap-adt/interfaces-adt-connection';

/** The call a wire line was made in: a `tools/call`, a script run, both or neither. */
export interface WireCall {
  /** The `tools/call` JSON-RPC id — the run's starting call's inside a run. */
  readonly call: string | number | undefined;
  /** The script run's handle. */
  readonly run: string | undefined;
  /** The script's call number in its run (`mcp.call`'s id, from 1). */
  readonly runCall: number | undefined;
}

const calls = new AsyncLocalStorage<WireCall>();

/** Run `fn` as the `tools/call` of JSON-RPC id `call`. */
export function inToolCall<T>(call: string | number, fn: () => T): T {
  return calls.run({ call, run: undefined, runCall: undefined }, fn);
}

/** Run `fn` as call `runCall` of script run `run`, started by `call`. */
export function inScriptRun<T>(
  started: string | number | undefined,
  run: string,
  runCall: number | undefined,
  fn: () => T,
): T {
  return calls.run({ call: started, run, runCall }, fn);
}

/** Run `fn` outside any call: what it sends is no call's. */
export function outsideCalls<T>(fn: () => T): T {
  return calls.exit(fn);
}

/** The call the current code runs in; `undefined` outside any. */
export function currentWireCall(): WireCall | undefined {
  return calls.getStore();
}

/** One exchange as its lines name it. */
export interface WireExchange {
  readonly connection: object;
  readonly x: number;
  readonly rid: string | undefined;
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
 * The prefix of every line of one exchange (or, `x` absent, of a
 * connection's line outside one; `connection` absent, of a line the
 * connection wrote while it was being built).
 */
export function wirePrefix(
  connection: string | undefined,
  x: number | undefined,
  rid: string | undefined,
  call: WireCall | undefined = currentWireCall(),
): string {
  return [
    `conn=${token(connection)}`,
    `x=${token(x)}`,
    `rid=${token(rid)}`,
    `call=${token(call?.call)}`,
    `run=${token(call?.run)}`,
    `run_call=${token(call?.runCall)}`,
  ].join(' ');
}

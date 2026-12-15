/**
 * The client's end of a connection for the shim's suites: raw JSON-RPC out
 * over the SDK's in-memory transport, every message in recorded, and the
 * readers of a response. Not a test file: imported by them.
 */
import assert from 'node:assert/strict';
import type { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type {
  JSONRPCMessage,
  RequestId,
} from '@modelcontextprotocol/sdk/types.js';

/** The client's end of a connection: raw JSON-RPC out, every message in recorded. */
export class RawClient {
  readonly received: JSONRPCMessage[] = [];
  readonly #transport: InMemoryTransport;
  readonly #waiting = new Map<RequestId, (message: JSONRPCMessage) => void>();
  #nextId = 1;

  constructor(transport: InMemoryTransport) {
    this.#transport = transport;
    transport.onmessage = (message) => {
      this.received.push(message);
      if (!('method' in message) && message.id !== undefined) {
        this.#waiting.get(message.id)?.(message);
        this.#waiting.delete(message.id);
      }
    };
  }

  start(): Promise<void> {
    return this.#transport.start();
  }

  /** Sends request `method` and answers its response. */
  request(method: string, params?: Record<string, unknown>) {
    const id = this.#nextId++;
    const answered = new Promise<JSONRPCMessage>((resolve) => {
      this.#waiting.set(id, resolve);
    });
    return this.#transport
      .send({
        jsonrpc: '2.0',
        id,
        method,
        ...(params !== undefined && { params }),
      })
      .then(() => answered);
  }

  notify(method: string, params?: Record<string, unknown>): Promise<void> {
    return this.#transport.send({
      jsonrpc: '2.0',
      method,
      ...(params !== undefined && { params }),
    });
  }
}

/** The `result` of a response, else a failure naming what came. */
export function resultOf(message: JSONRPCMessage): Record<string, unknown> {
  assert.ok('result' in message, `a result: ${JSON.stringify(message)}`);
  return message.result;
}

/** The `error` of a response, else a failure naming what came. */
export function errorOf(message: JSONRPCMessage) {
  assert.ok('error' in message, `an error: ${JSON.stringify(message)}`);
  return message.error;
}

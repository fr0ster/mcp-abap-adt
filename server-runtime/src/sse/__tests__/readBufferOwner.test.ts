/**
 * The read buffer of SSE (ARCHITECTURE.md "Transport Servers"): each connection's instance makes its
 * own, with the server's bound (absent: the default); two connections never
 * share one; `readBuffer: false` gives none; a bound that is not a positive
 * whole number is refused at construction, before any stream.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import {
  DEFAULT_READ_BUFFER_MB,
  InstanceReadBuffer,
} from '@mcp-abap-adt/lib/embeddable';
import { CompositeHandlersRegistry } from '@mcp-abap-adt/lib/handlers';
import { SseServer } from '../SseServer.js';
import { type SseStand, sseStand } from './shutdown/harness';

let s: SseStand | undefined;

beforeEach(() => {
  mock.method(console, 'error', () => {});
});

afterEach(async () => {
  await s?.close();
  s = undefined;
  mock.restoreAll();
});

/** The read buffers of the open connections' instances. */
const buffers = (stand: SseStand) =>
  [
    ...(
      stand.sse as unknown as {
        sessions: Map<
          string,
          { server: { readBuffer: InstanceReadBuffer | undefined } }
        >;
      }
    ).sessions.values(),
  ].map((entry) => entry.server.readBuffer);

/** The bound a buffer was made with, in bytes. */
const boundOf = (buffer: InstanceReadBuffer | undefined) =>
  (buffer as unknown as { bound: number } | undefined)?.bound;

const MB = 1024 * 1024;

describe('the read buffer of SSE', () => {
  it('absent gives one per connection, with the default bound; two connections never share one', async () => {
    s = await sseStand();
    await s.open();
    await s.open();
    const [first, second] = buffers(s);
    assert.ok(first instanceof InstanceReadBuffer);
    assert.ok(second instanceof InstanceReadBuffer);
    assert.notEqual(first, second);
    assert.equal(boundOf(first), DEFAULT_READ_BUFFER_MB * MB);
  });

  it('the bound given is each connection’s', async () => {
    s = await sseStand({ server: { readBuffer: { maxMegabytes: 2 } } });
    await s.open();
    assert.deepStrictEqual(buffers(s).map(boundOf), [2 * MB]);
  });

  it('readBuffer: false gives none', async () => {
    s = await sseStand({ server: { readBuffer: false } });
    await s.open();
    assert.deepStrictEqual(buffers(s), [undefined]);
  });

  it('a bound that is not a positive whole number is refused at construction', () => {
    for (const maxMegabytes of [0, -1, 1.5])
      assert.throws(
        () =>
          new SseServer(new CompositeHandlersRegistry([]), {
            readBuffer: { maxMegabytes },
          }),
        /positive whole number of megabytes/,
      );
  });
});

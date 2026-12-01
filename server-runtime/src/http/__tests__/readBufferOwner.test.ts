/**
 * The read buffer of the pool (ARCHITECTURE.md "Transport Servers"): every pooled instance makes its
 * own, beside its long session, with the server's bound (absent: the
 * default); `readBuffer: false` gives none; a bound that is not a positive
 * whole number is refused at construction. The routing server holds none.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_READ_BUFFER_MB,
  InstanceReadBuffer,
} from '@mcp-abap-adt/lib/embeddable';
import { CompositeHandlersRegistry } from '@mcp-abap-adt/lib/handlers';
import { StreamableHttpServer } from '../StreamableHttpServer.js';

type Held = { readBuffer: InstanceReadBuffer | undefined };

const instanceOf = (server: StreamableHttpServer): Held =>
  (
    server as unknown as {
      createPerRequestServer(): Held;
    }
  ).createPerRequestServer();

/** The bound a buffer was made with, in bytes. */
const boundOf = (buffer: InstanceReadBuffer | undefined) =>
  (buffer as unknown as { bound: number } | undefined)?.bound;

const MB = 1024 * 1024;

describe('the read buffer of the pool', () => {
  it('absent gives one per instance, with the default bound; two instances never share one', () => {
    const server = new StreamableHttpServer(new CompositeHandlersRegistry([]));
    const first = instanceOf(server).readBuffer;
    const second = instanceOf(server).readBuffer;
    assert.ok(first instanceof InstanceReadBuffer);
    assert.ok(second instanceof InstanceReadBuffer);
    assert.notEqual(first, second);
    assert.equal(boundOf(first), DEFAULT_READ_BUFFER_MB * MB);
  });

  it('the bound given is each instance’s', () => {
    const server = new StreamableHttpServer(new CompositeHandlersRegistry([]), {
      readBuffer: { maxMegabytes: 2 },
    });
    assert.equal(boundOf(instanceOf(server).readBuffer), 2 * MB);
  });

  it('readBuffer: false gives none', () => {
    const server = new StreamableHttpServer(new CompositeHandlersRegistry([]), {
      readBuffer: false,
    });
    assert.equal(instanceOf(server).readBuffer, undefined);
  });

  it('a bound that is not a positive whole number is refused at construction', () => {
    for (const maxMegabytes of [0, -1, 1.5])
      assert.throws(
        () =>
          new StreamableHttpServer(new CompositeHandlersRegistry([]), {
            readBuffer: { maxMegabytes },
          }),
        /positive whole number of megabytes/,
      );
  });

  it('the routing server holds none', () => {
    const server = new StreamableHttpServer(new CompositeHandlersRegistry([]));
    assert.equal((server as unknown as Held).readBuffer, undefined);
  });
});

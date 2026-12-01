/**
 * The read buffer of the stdio instance (ARCHITECTURE.md "Transport Servers"): the process's one
 * instance makes its own at construction, with the bound given (absent:
 * the default); `readBuffer: false` gives none; a bound that is not a
 * positive whole number is refused at construction; two instances never
 * share one.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_READ_BUFFER_MB,
  InstanceReadBuffer,
} from '@mcp-abap-adt/lib/embeddable';
import { CompositeHandlersRegistry } from '@mcp-abap-adt/lib/handlers';
import { StdioServer, type StdioServerOptions } from '../StdioServer.js';

const bufferOf = (options?: StdioServerOptions) =>
  (
    new StdioServer(
      new CompositeHandlersRegistry([]),
      undefined,
      options,
    ) as unknown as { readBuffer: InstanceReadBuffer | undefined }
  ).readBuffer;

/** The bound a buffer was made with, in bytes. */
const boundOf = (buffer: InstanceReadBuffer | undefined) =>
  (buffer as unknown as { bound: number } | undefined)?.bound;

const MB = 1024 * 1024;

describe('the read buffer of the stdio instance', () => {
  it('absent gives one, with the default bound; two instances never share one', () => {
    const first = bufferOf();
    const second = bufferOf();
    assert.ok(first instanceof InstanceReadBuffer);
    assert.ok(second instanceof InstanceReadBuffer);
    assert.notEqual(first, second);
    assert.equal(boundOf(first), DEFAULT_READ_BUFFER_MB * MB);
  });

  it('the bound given is the instance’s', () => {
    assert.equal(
      boundOf(bufferOf({ readBuffer: { maxMegabytes: 3 } })),
      3 * MB,
    );
  });

  it('readBuffer: false gives none', () => {
    assert.equal(bufferOf({ readBuffer: false }), undefined);
  });

  it('a bound that is not a positive whole number is refused at construction', () => {
    for (const maxMegabytes of [0, -1, 1.5])
      assert.throws(
        () => bufferOf({ readBuffer: { maxMegabytes } }),
        /positive whole number of megabytes/,
      );
  });
});

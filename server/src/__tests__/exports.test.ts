/**
 * `@mcp-abap-adt/core` keeps every name it exported before its code moved to
 * `@mcp-abap-adt/server-runtime` (19.2.0): the compiler checks the names
 * (`exports.typecheck.ts`, `npm --prefix server run test:check`).
 *
 * Here, the one export that is not a plain re-export: core's `StdioServer`
 * answers core's version when it is constructed without one, whatever version
 * the runtime has.
 */
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import * as runtimeVersion from '../../../server-runtime/src/runtimeVersion';

// server-runtime's RUNTIME_VERSION replaced on its module before the servers
// load (they read it when constructed): the entry's
// own version must win over it.
mock.property(runtimeVersion, 'RUNTIME_VERSION', '0.0.0-runtime');

import { CompositeHandlersRegistry } from '@mcp-abap-adt/lib/handlers';
import * as runtime from '@mcp-abap-adt/server-runtime/stdio/server';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { CORE_VERSION } from '../coreVersion';
import * as core from '../index';

async function versionAnswered(server: {
  start(destination: undefined, transport: InMemoryTransport): Promise<void>;
  close?(): Promise<void>;
}): Promise<string | undefined> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'exports-test', version: '1.0.0' });
  await Promise.all([
    server.start(undefined, serverSide),
    client.connect(clientSide),
  ]);
  try {
    return client.getServerVersion()?.version;
  } finally {
    await client.close();
  }
}

describe("core's StdioServer answers core's version", () => {
  it('the runtime version module is mocked to another value', async () => {
    const server = new runtime.StdioServer(
      new CompositeHandlersRegistry([]),
      undefined,
    );
    assert.equal(await versionAnswered(server), '0.0.0-runtime');
    assert.notEqual(CORE_VERSION, '0.0.0-runtime');
  });

  it('without a version: CORE_VERSION', async () => {
    const server = new core.StdioServer(
      new CompositeHandlersRegistry([]),
      undefined,
    );
    assert.equal(await versionAnswered(server), CORE_VERSION);
  });

  it('with a version: that version', async () => {
    const server = new core.StdioServer(
      new CompositeHandlersRegistry([]),
      undefined,
      { version: '9.9.9-given' },
    );
    assert.equal(await versionAnswered(server), '9.9.9-given');
  });

  it('is the runtime StdioServer underneath', () => {
    const server = new core.StdioServer(
      new CompositeHandlersRegistry([]),
      undefined,
    );
    assert.ok(server instanceof runtime.StdioServer);
  });
});

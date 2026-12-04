/**
 * A `createRegistry()` registry takes its hosting server's options (D26 E8,
 * the owner's Q10 (c)): on a server, the server's `systemType` decides the
 * tools listed, whatever the exporter states — the exporter's `systemType`
 * applies to its own paths (`getHandlerEntries()`, `registerOnServer`).
 */

import assert from 'node:assert/strict';
import { it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { EmbeddableMcpServer } from '../../embeddable/EmbeddableMcpServer';
import { HandlerExporter } from '../../lib/handlers/HandlerExporter';
import { stand } from './scriptRuns/runHarness';

async function listed(
  serverKind: 'onprem' | 'cloud',
  exporterKind: 'onprem' | 'cloud',
): Promise<string[]> {
  const server = new EmbeddableMcpServer({
    connection: {} as never,
    systemType: serverKind,
    handlersRegistry: new HandlerExporter({
      systemType: exporterKind,
    }).createRegistry(),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'kinds', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    return (await client.listTools()).tools.map((tool) => tool.name).sort();
  } finally {
    await client.close();
  }
}

it("the server's systemType decides the listing, not the exporter's", async () => {
  const onpremServer = await listed('onprem', 'cloud');
  assert.deepStrictEqual(onpremServer, await listed('onprem', 'onprem'));
  const cloudServer = await listed('cloud', 'onprem');
  assert.deepStrictEqual(cloudServer, await listed('cloud', 'cloud'));
  assert.notDeepStrictEqual(onpremServer, cloudServer);
});

it('createRegistry().registerAllTools() on a plain McpServer registers no script tool, scriptRuns given or not (spec §4.2, §4.3)', async () => {
  const server = new McpServer({ name: 'plain', version: '1.0.0' });
  new HandlerExporter({
    systemType: 'onprem',
    scriptRuns: {
      owner: stand().owner,
      tools: { admit: () => ({ allowed: true }) },
    },
  })
    .createRegistry()
    .registerAllTools(server);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'plain', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    assert.ok(names.includes('GetClass'));
    for (const name of ['RunScript', 'StopScript', 'GetScriptRun']) {
      assert.equal(names.includes(name), false, name);
    }
  } finally {
    await client.close();
  }
});

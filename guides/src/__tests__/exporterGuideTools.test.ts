/**
 * The guide tools on the exporter path (owner, 2026-12-13): an embedder that
 * gives `HandlerExporter` the guides and the library gets FindGuide,
 * ReadGuide and FindTool from both of its paths — the entries
 * `getHandlerEntries()` hands out and the tools `registerOnServer()`
 * registers —, built from that path's own view, under its access lists.
 *
 * Runs in the unit suite: nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { parseDeniedEntry } from '../../../src/lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { HandlerExporter } from '../../../src/lib/handlers/HandlerExporter';
import { noConnection } from '../../../src/lib/handlers/noConnection';
import { guidesProvider } from '../index';

afterEach(() => {
  resetProcessLatchForTests();
});

const NAMES = ['FindGuide', 'ReadGuide', 'FindTool'];

function exporter(denied: readonly string[] = []): HandlerExporter {
  const library = scriptLibraryProvider();
  return new HandlerExporter({
    resourceProviders: [guidesProvider({ library }), library],
    deniedActions: denied.map((entry) => parseDeniedEntry(entry, 'test')),
  });
}

describe('the guide tools on the exporter', () => {
  it('are handed out by getHandlerEntries, and answer', async () => {
    const entries = exporter().getHandlerEntries();
    const names = entries.map((entry) => entry.toolDefinition.name);
    for (const name of NAMES) assert.ok(names.includes(name), name);
    // This exporter serves no run by URI, so no list of scripts to run.
    assert.equal(names.includes('RunScript'), false);
    assert.equal(names.includes('FindScript'), false);
    const find = entries.find(
      (entry) => entry.toolDefinition.name === 'FindGuide',
    );
    assert.ok(find !== undefined);
    const answer = await find.call(
      { connection: noConnection, logger: undefined },
      { query: 'job' },
    );
    assert.equal(answer.isError === true, false, JSON.stringify(answer));
    assert.ok(
      JSON.stringify(answer).includes('workaround/logs'),
      JSON.stringify(answer),
    );
  });

  it('ReadGuide says which URIs there are where no store keeps any', async () => {
    const read = exporter()
      .getHandlerEntries()
      .find((entry) => entry.toolDefinition.name === 'ReadGuide');
    assert.ok(read !== undefined);
    await assert.rejects(
      async () =>
        read.call(
          { connection: noConnection, logger: undefined },
          { uri: 'mcp-abap://resource/0' },
        ),
      { serverRefusal: 'guide_not_available' },
    );
  });

  it('are registered by registerOnServer, under the deny list', async () => {
    const server = new McpServer({ name: 'embedder', version: '1.0.0' });
    exporter(['FindTool']).registerOnServer(server, async () => noConnection);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'c', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name);
      // No store: no own guide to find.
      assert.equal(JSON.stringify(tools).includes('"own"'), false);
      assert.ok(names.includes('FindGuide'), names.join(' '));
      assert.ok(names.includes('ReadGuide'), names.join(' '));
      assert.equal(names.includes('FindTool'), false);
      const read = await client.callTool({
        name: 'ReadGuide',
        arguments: { uri: 'mcp-abap://guide/index' },
      });
      assert.equal(read.isError === true, false, JSON.stringify(read));
    } finally {
      await client.close();
      await server.close();
    }
  });
});

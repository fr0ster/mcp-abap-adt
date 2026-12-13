/**
 * What a client gets at initialize from a server serving the guides and the
 * library (owner, 2026-12-13): the instructions carry the entry guidance —
 * the finding steps, the two analytics use cases, the chain pattern — and
 * the server's description names where its guidance starts.
 *
 * Runs in the unit suite: a real server over the SDK's in-memory transport.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { fullToolSet, registryOf } from '@mcp-abap-adt/lib/tool-set';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { scriptLibraryProvider } from '../../../script-library/src/provider';
import { ProviderServer } from '../../../src/__tests__/unit/resources/providerStand';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { guidesProvider } from '../index';

afterEach(() => {
  resetProcessLatchForTests();
});

async function initialized(): Promise<{
  readonly instructions: string;
  readonly description: string | undefined;
}> {
  const library = scriptLibraryProvider();
  const server = new ProviderServer({
    registry: registryOf(fullToolSet, 'stdio', { dataTools: false }),
    providers: [guidesProvider({ library }), library],
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'initialize', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    return {
      instructions: client.getInstructions() ?? '',
      description: client.getServerVersion()?.description,
    };
  } finally {
    await client.close();
    await server.close();
  }
}

describe('initialize', () => {
  it('the instructions hold the finding steps, the two use cases and the chain pattern', async () => {
    const { instructions } = await initialized();
    for (const piece of [
      'mcp-abap://guide/usecase/analytics/explain-report',
      'mcp-abap://guide/usecase/analytics/change-impact',
      'query',
      'only the tool hints',
      'mcp-abap://guide/tool-search',
      'mcp-abap://library/<group>',
      'one script of your own',
    ]) {
      assert.ok(instructions.includes(piece), `${piece}\n${instructions}`);
    }
  });

  it('the server describes itself and where its guidance starts', async () => {
    const { description } = await initialized();
    assert.ok(description !== undefined);
    assert.ok(description.includes('SAP'), description);
    assert.ok(description.includes('mcp-abap://guide/index'), description);
  });
});

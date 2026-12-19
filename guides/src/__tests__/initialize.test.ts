/**
 * What a client gets at initialize from a server serving the guides and the
 * library (owner, 2026-12-13): the instructions carry the entry guidance —
 * the finding steps, the catalog of the analytics scripts, the chain pattern — and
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
import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import { ProviderServer } from '../../../src/__tests__/unit/resources/providerStand';
import { fakeRunner } from '../../../src/__tests__/unit/scriptRuns/runHarness';
import { parseDeniedEntry } from '../../../src/lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../src/lib/activeTools';
import { ScriptRunOwner } from '../../../src/lib/scriptRuns/owner';
import { guidesProvider } from '../index';

afterEach(() => {
  resetProcessLatchForTests();
});

/** A server serving the guides and the library, with an owner of script runs; `denied`, its deny list. */
async function initialized(denied: readonly string[] = []): Promise<{
  readonly instructions: string;
  readonly description: string | undefined;
}> {
  const library = scriptLibraryProvider();
  const server = new ProviderServer({
    registry: registryOf(
      fullToolSet,
      'stdio',
      { dataTools: false },
      denied.map((entry) => parseDeniedEntry(entry, 'test')),
    ),
    providers: [guidesProvider({ library }), library],
    owner: new ScriptRunOwner({
      store: new InMemoryScriptRuns(),
      runner: fakeRunner([]),
      resources: new MemoryResourceStore(),
    }),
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
  it('the instructions hold the finding steps and the chain pattern', async () => {
    const { instructions } = await initialized();
    for (const piece of [
      'FindGuide',
      'query',
      'a tool hint says how one object class is built',
      'mcp-abap://guide/tool-search',
      'mcp-abap://library/<group>',
      'one script of your own',
    ]) {
      assert.ok(instructions.includes(piece), `${piece}\n${instructions}`);
    }
  });

  it('the first guidance line names the analytics catalog; none names a page of a use case', async () => {
    const { instructions } = await initialized();
    const lines = instructions.split('\n');
    const guidance = lines.find((line) => line.includes('mcp-abap://'));
    assert.ok(guidance?.includes('mcp-abap://library/analytics'), instructions);
    assert.ok(!instructions.includes('usecase'), instructions);
    // The library names the analysis chain and its catalog.
    const chain = lines.find((line) => line.includes('corpus.js'));
    assert.ok(chain !== undefined, instructions);
    for (const piece of ['`root`', 'call-graph.js', 'excerpt.js']) {
      assert.ok(chain.includes(piece), `${piece}\n${chain}`);
    }
  });

  it('names no run, no library and no scripts guide where the run tool is denied (owner, 2026-12-16)', async () => {
    const { instructions } = await initialized(['RunScript']);
    for (const piece of [
      'RunScript',
      'mcp-abap://library',
      'mcp-abap://guide/scripts',
    ]) {
      assert.equal(
        instructions.includes(piece),
        false,
        `${piece}\n${instructions}`,
      );
    }
    assert.ok(instructions.includes('mcp-abap://guide/index'), instructions);
  });

  it('the server describes itself and where its guidance starts', async () => {
    const { description } = await initialized();
    assert.ok(description !== undefined);
    assert.ok(description.includes('SAP'), description);
    assert.ok(description.includes('mcp-abap://guide/index'), description);
  });
});

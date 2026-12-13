/**
 * The server's `instructions` (spec §5): sent at initialize, built at
 * construction from the tool set's family and the resource providers — a
 * fixed opening line, then each provider's `instructionLines(setKind)`.
 * No tool list.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import { instructionsFor } from '../../lib/instructions';
import type { ResourceProvider } from '../../lib/resources/providers';
import type { ProviderSetKind } from '../../lib/resources/providerView';
import { compactToolSetOf, fullToolSet, registryOf } from '../../lib/toolSet';
import {
  fakeProvider,
  GUIDE_INDEX_URI,
  ProviderServer,
} from './resources/providerStand';

afterEach(() => {
  resetProcessLatchForTests();
});

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

const GUIDE_LINE = `The guides: read ${GUIDE_INDEX_URI} first.`;

/** The fake provider, adding one line that names the guide index; records each kind asked. */
function providerWithLines(): ResourceProvider & {
  readonly asked: ProviderSetKind[];
} {
  const asked: ProviderSetKind[] = [];
  return {
    ...fakeProvider(),
    asked,
    instructionLines(setKind) {
      asked.push(setKind);
      return [GUIDE_LINE];
    },
  };
}

/** What `server` answers initialize with, as a client reads it. */
async function instructionsOf(server: ProviderServer): Promise<string> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'instructions', version: '1.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    const instructions = client.getInstructions();
    assert.ok(instructions !== undefined, 'initialize carries instructions');
    return instructions;
  } finally {
    await client.close();
  }
}

const coreRegistry = () =>
  registryOf(fullToolSet, 'stdio', { dataTools: false });
const compactRegistry = () =>
  registryOf(compactSet, 'stdio', { dataTools: false });

describe('instructions at initialize', () => {
  it("hold the opening line naming ListResources and each provider's lines", async () => {
    const provider = providerWithLines();
    const instructions = await instructionsOf(
      new ProviderServer({ registry: coreRegistry(), providers: [provider] }),
    );
    const lines = instructions.split('\n');
    assert.ok(lines[0]?.includes('ListResources'), instructions);
    assert.ok(lines.includes(GUIDE_LINE), instructions);
    assert.deepEqual(provider.asked, ['core']);
  });

  it('hold the opening line alone without a provider', async () => {
    const instructions = await instructionsOf(
      new ProviderServer({ registry: coreRegistry() }),
    );
    assert.equal(instructions, instructionsFor('core', []));
    assert.equal(instructions.includes('\n'), false);
  });

  it('name RunScript on core and HandlerScriptRun on compact', async () => {
    const core = await instructionsOf(
      new ProviderServer({ registry: coreRegistry(), toolSetKind: 'core' }),
    );
    assert.ok(core.includes('RunScript'), core);
    assert.equal(core.includes('HandlerScriptRun'), false);
    const provider = providerWithLines();
    const compact = await instructionsOf(
      new ProviderServer({
        registry: compactRegistry(),
        toolSetKind: 'compact',
        providers: [provider],
      }),
    );
    const opening = compact.split('\n')[0] ?? '';
    assert.ok(opening.includes('HandlerScriptRun'), compact);
    assert.equal(opening.includes('RunScript'), false);
    assert.deepEqual(provider.asked, ['compact']);
  });

  it('take compact from the script-run tools the host states, without a kind', async () => {
    const instructions = await instructionsOf(
      new ProviderServer({
        registry: coreRegistry(),
        scriptRunTools: { tools: 'compact', scope: 'all' },
      }),
    );
    assert.equal(instructions, instructionsFor('compact', []));
  });
});

describe('instructionsFor', () => {
  it('joins the opening line and the lines of every provider, in order', () => {
    const first = providerWithLines();
    const second: ResourceProvider = {
      ...fakeProvider(),
      instructionLines: () => ['second a', 'second b'],
    };
    const lines = instructionsFor('core', [
      first,
      fakeProvider(),
      second,
    ]).split('\n');
    assert.deepEqual(lines.slice(1), [GUIDE_LINE, 'second a', 'second b']);
  });
});

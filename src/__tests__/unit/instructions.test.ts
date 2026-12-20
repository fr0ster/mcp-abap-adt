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
import { InMemoryScriptRuns } from '../../../script-runs/src/InMemoryScriptRuns';
import { MemoryResourceStore } from '../../../server-runtime/src/resourceStore';
import { parseDeniedEntry } from '../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../lib/activeTools';
import { CompositeHandlersRegistry } from '../../lib/handlers/registry/CompositeHandlersRegistry';
import { instructionsFor } from '../../lib/instructions';
import type { ResourceProvider } from '../../lib/resources/providers';
import type { ProviderSetKind } from '../../lib/resources/providerView';
import { ScriptRunOwner } from '../../lib/scriptRuns/owner';
import { compactToolSetOf, fullToolSet, registryOf } from '../../lib/toolSet';
import {
  fakeProvider,
  GUIDE_INDEX_URI,
  ProviderServer,
} from './resources/providerStand';
import { fakeRunner } from './scriptRuns/runHarness';

/** An owner of script runs: the instance serves the run tool its instructions name. */
const owner = () =>
  new ScriptRunOwner({
    store: new InMemoryScriptRuns(),
    runner: fakeRunner([]),
    resources: new MemoryResourceStore(),
  });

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
function providerWithLines(): ReturnType<typeof fakeProvider> & {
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
      new ProviderServer({ registry: coreRegistry(), owner: owner() }),
    );
    assert.equal(instructions, instructionsFor('core', []));
    assert.equal(instructions.includes('\n'), false);
  });

  it('name RunScript on core and HandlerScriptRun on compact', async () => {
    const core = await instructionsOf(
      new ProviderServer({
        registry: coreRegistry(),
        toolSetKind: 'core',
        owner: owner(),
      }),
    );
    assert.ok(core.includes('RunScript'), core);
    assert.equal(core.includes('HandlerScriptRun'), false);
    const provider = providerWithLines();
    const compact = await instructionsOf(
      new ProviderServer({
        registry: compactRegistry(),
        toolSetKind: 'compact',
        providers: [provider],
        owner: owner(),
      }),
    );
    const opening = compact.split('\n')[0] ?? '';
    assert.ok(opening.includes('HandlerScriptRun'), compact);
    assert.equal(opening.includes('RunScript'), false);
    assert.deepEqual(provider.asked, ['compact']);
  });

  it('name one family in the instructions and the view: the one stated, over the registry it serves', async () => {
    // The family resolved at construction is the view's too: a core
    // registry under a stated compact family is compact in both.
    const provider = providerWithLines();
    const server = new ProviderServer({
      registry: coreRegistry(),
      toolSetKind: 'compact',
      providers: [provider],
      owner: owner(),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'view', version: '1.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    try {
      const instructions = client.getInstructions() ?? '';
      assert.ok(instructions.includes('HandlerScriptRun'), instructions);
      await client.callTool({ name: 'ListResources', arguments: {} });
    } finally {
      await client.close();
    }
    assert.equal(provider.views.at(-1)?.setKind, 'compact');
  });

  it('name no run where the model is served none: no owner, or the run tool denied (owner, 2026-12-16)', async () => {
    const without = await instructionsOf(
      new ProviderServer({ registry: coreRegistry() }),
    );
    assert.equal(without.includes('RunScript'), false, without);
    assert.equal(without, instructionsFor('core', [], { scriptRuns: false }));
    const denied = await instructionsOf(
      new ProviderServer({
        registry: registryOf(fullToolSet, 'stdio', { dataTools: false }, [
          parseDeniedEntry('RunScript', 'test'),
        ]),
        owner: owner(),
      }),
    );
    assert.equal(denied.includes('RunScript'), false, denied);
  });

  it('take compact from the script-run tools the host states, without a kind', async () => {
    const instructions = await instructionsOf(
      new ProviderServer({
        // A registry that declares no family.
        registry: new CompositeHandlersRegistry([]),
        scriptRunTools: { tools: 'compact', scope: 'all' },
        owner: owner(),
      }),
    );
    assert.equal(instructions, instructionsFor('compact', []));
  });
});

describe('instructionsFor', () => {
  it('names the profile of the start and its purpose after the opening line; nothing where none is', () => {
    const after = (
      profile?: { name: string; purpose: string | undefined },
      profileSwitch = true,
    ) =>
      instructionsFor('core', [], { scriptRuns: true, profile, profileSwitch })
        .split('\n')
        .slice(1);
    assert.deepEqual(after({ name: 'support', purpose: 'Find a fault.' }), [
      'The server starts with the tool profile "support". Find a fault. UseProfile switches the tools to another kind of work, and its answer names the profile that holds from then on.',
    ]);
    assert.deepEqual(after({ name: 'mine', purpose: undefined }), [
      'The server starts with the tool profile "mine". UseProfile switches the tools to another kind of work, and its answer names the profile that holds from then on.',
    ]);
    assert.deepEqual(after(), []);
    // Without the switch its tool is not named.
    assert.deepEqual(
      after({ name: 'support', purpose: 'Find a fault.' }, false),
      ['The server starts with the tool profile "support". Find a fault.'],
    );
  });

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

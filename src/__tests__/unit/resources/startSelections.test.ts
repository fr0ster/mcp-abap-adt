/**
 * `StartSelections`: the instances of one server take what the first one
 * selected of the providers, and never what was selected for another view.
 * Each case hands one `StartSelections` to two instances that differ — the
 * set, the kind, an access list, the family, the owner's bounds — and
 * compares what the second lists and answers with an instance of its own.
 *
 * Runs in the unit suite: instances over an in-memory transport on an
 * injected connection; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import type { IHandlersRegistry } from '../../../lib/handlers/interfaces';
import { StartSelections } from '../../../lib/resources/startSelections';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { fullReadOnlyToolSet, fullToolSet } from '../../../lib/toolSet';
import {
  compactTinyToolSet,
  registryOf,
  tinyToolSet,
} from '../../helpers/tinySets';
import { fakeRunner } from '../scriptRuns/runHarness';
import { ProviderServer } from './providerStand';

/** One provider list for every instance, as a server hands it. */
const PROVIDERS = launcherResourceProviders({});

/** What an instance is made of beside the shared selections. */
interface Start {
  readonly registry: IHandlersRegistry;
  readonly systemType?: 'onprem' | 'cloud' | undefined;
  readonly nestingDepth?: number | undefined;
}

/** Everything a client is listed and shown of the providers by an instance of `start`. */
async function shown(
  start: Start,
  startSelections: StartSelections,
): Promise<unknown> {
  const server = new ProviderServer({
    registry: start.registry,
    owner: new ScriptRunOwner({
      store: new InMemoryScriptRuns(),
      runner: fakeRunner([]),
      resources: new MemoryResourceStore(),
      scriptNestingDepth: start.nestingDepth,
    }),
    systemType: start.systemType,
    providers: PROVIDERS,
    startSelections,
  });
  const client = new Client({ name: 'selections', version: '0' });
  const [near, far] = InMemoryTransport.createLinkedPair();
  await server.connect(far);
  await client.connect(near);
  try {
    const { tools } = await client.listTools();
    const { prompts } = await client.listPrompts();
    const answers: unknown[] = [];
    if (tools.some((tool) => tool.name === 'FindTool')) {
      for (const query of ['class', 'transport', 'debug']) {
        answers.push(
          await client.callTool({ name: 'FindTool', arguments: { query } }),
        );
      }
    }
    return { tools, prompts, answers };
  } finally {
    await client.close();
    await server.close();
  }
}

const full = () => registryOf(fullToolSet, 'stdio', { dataTools: true });
const denying = (...entries: string[]) =>
  registryOf(
    fullToolSet,
    'stdio',
    { dataTools: true },
    entries.map((entry) => parseDeniedEntry(entry, 'test')),
  );

/** Starts that differ from `full` on premise, by what differs. */
const OTHERS: ReadonlyArray<readonly [string, () => Start]> = [
  ['the kind', () => ({ registry: full(), systemType: 'cloud' })],
  [
    'the set',
    () => ({
      registry: registryOf(fullReadOnlyToolSet, 'stdio', { dataTools: true }),
    }),
  ],
  [
    'the profile',
    () => ({ registry: registryOf(tinyToolSet, 'stdio', { dataTools: true }) }),
  ],
  [
    'the family',
    () => ({
      registry: registryOf(compactTinyToolSet, 'stdio', { dataTools: true }),
    }),
  ],
  [
    'a denied tool',
    () => ({ registry: denying('GetWhereUsed', 'CreateClass') }),
  ],
  [
    'a tool left to scripts',
    () => ({
      registry: registryOf(fullToolSet, 'stdio', { dataTools: true }, [], {
        scriptOnlyActions: [parseScriptOnlyEntry('GetClass', 'test')],
      }),
    }),
  ],
  ['a bound of the owner', () => ({ registry: full(), nestingDepth: 0 })],
];

describe('the selections a server hands to its instances', () => {
  it('serve a second instance of the same start what its own would', async () => {
    const start: Start = { registry: full() };
    const shared = new StartSelections();
    const first = await shown(start, shared);
    assert.deepEqual(await shown(start, shared), first);
    assert.deepEqual(await shown(start, new StartSelections()), first);
  });

  for (const [what, other] of OTHERS) {
    it(`are never another view's: ${what}`, async () => {
      const shared = new StartSelections();
      const base: Start = { registry: full() };
      const first = await shown(base, shared);
      const start = other();
      const own = await shown(start, new StartSelections());
      assert.notDeepEqual(own, first, 'the case must show a difference');
      assert.deepEqual(await shown(start, shared), own);
      // And the first start still takes its own.
      assert.deepEqual(await shown(base, shared), first);
    });
  }

  it('are never another registry’s of the same tools in the same words', async () => {
    // Values of one field denied: the tool keeps its name and words.
    const compact = (...entries: string[]) =>
      registryOf(
        compactTinyToolSet,
        'stdio',
        { dataTools: true },
        entries.map((entry) => parseDeniedEntry(entry, 'test')),
      );
    const selections = new StartSelections();
    await shown({ registry: compact() }, selections);
    const start: Start = {
      registry: compact('HandlerGet.CLASS', 'HandlerCreate.CLASS'),
    };
    assert.deepEqual(
      await shown(start, selections),
      await shown(start, new StartSelections()),
    );
  });
});

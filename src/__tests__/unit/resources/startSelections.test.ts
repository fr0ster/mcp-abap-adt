/**
 * `StartSelections`: the instances of one server take what the first one
 * selected of the providers, and never what was selected for another view.
 * Each case hands one `StartSelections` to two instances that differ — the
 * set, the kind, an access list, the family, the owner's bounds — and
 * compares what the second lists and answers with an instance of its own.
 * Then each fact a selection is made from, changed alone on a view made by
 * hand: every condition of the comparison decides by itself.
 *
 * Runs in the unit suite: instances over an in-memory transport on an
 * injected connection; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as z from 'zod';
import { InMemoryScriptRuns } from '../../../../script-runs/src/InMemoryScriptRuns';
import { launcherResourceProviders } from '../../../../server-runtime/src/resourceProviders';
import { MemoryResourceStore } from '../../../../server-runtime/src/resourceStore';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import type { IHandlersRegistry } from '../../../lib/handlers/interfaces';
import { NO_PROFILES } from '../../../lib/resources/providers';
import {
  type ProviderView,
  type ProviderViewInput,
  providerViewOf,
  toolFields,
  type ViewTool,
  viewToolOf,
} from '../../../lib/resources/providerView';
import {
  type StartFacts,
  StartSelections,
} from '../../../lib/resources/startSelections';
import { ScriptRunOwner } from '../../../lib/scriptRuns/owner';
import { fullReadOnlyToolSet, fullToolSet } from '../../../lib/toolSet';
import {
  compactTinyToolSet,
  registryOf,
  tinyToolSet,
} from '../../helpers/tinySets';
import { fakeRunner } from '../scriptRuns/runHarness';
import { fakeProvider, ProviderServer } from './providerStand';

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

/** Starts that differ from one of `registry` (`full`) on premise, by what differs. */
const OTHERS: ReadonlyArray<
  readonly [string, (registry: IHandlersRegistry) => Start]
> = [
  ['the kind', (registry) => ({ registry, systemType: 'cloud' })],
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
  ['a bound of the owner', (registry) => ({ registry, nestingDepth: 0 })],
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
      const start = other(base.registry);
      const own = await shown(start, new StartSelections());
      assert.notDeepEqual(own, first, 'the case must show a difference');
      assert.deepEqual(await shown(start, shared), own);
      // And the first start still takes its own.
      assert.deepEqual(await shown(base, shared), first);
    });
  }
});

/** A tool as two registries may list it: the same name and words, its own values. */
const toolOf = (
  name: string,
  values: readonly [string, ...string[]] = ['CLASS', 'PROGRAM'],
  description = `${name} reads`,
) =>
  viewToolOf(name, description, z.object({ object_type: z.enum(values) }), {});

const FIRST = fakeProvider();
const SECOND = fakeProvider();
const REGISTRY = {};

/** A view's input beside its defaults. */
function viewWith(input: Partial<ProviderViewInput> = {}): ProviderView {
  return providerViewOf({
    setKind: 'core',
    registered: {
      model: [toolOf('A'), toolOf('B')],
      script: [toolOf('C'), toolOf('D')],
    },
    may: () => true,
    ceiling: false,
    sessionKeys: 16,
    nestingDepth: 1,
    systemKind: 'onprem',
    codeRuns: true,
    ...input,
  });
}

const factsWith = (facts: Partial<StartFacts> = {}): StartFacts => ({
  registry: REGISTRY,
  providers: [FIRST],
  view: viewWith(),
  stateHandle: false,
  profiles: NO_PROFILES,
  ...facts,
});

const withTools = (
  model: readonly ViewTool[],
  script: readonly ViewTool[],
): Partial<StartFacts> => ({
  view: viewWith({ registered: { model, script } }),
});

/** One fact changed, all others equal: each is a condition of its own. */
const ONE_FACT: ReadonlyArray<readonly [string, Partial<StartFacts>]> = [
  ['the registry', { registry: {} }],
  ['the state handle', { stateHandle: true }],
  ['the profile in use', { profiles: { ...NO_PROFILES, inUse: 'read-code' } }],
  [
    'the profiles a switch takes',
    { profiles: { ...NO_PROFILES, switchable: ['read-code'] } },
  ],
  [
    'what a switch serves',
    { profiles: { ...NO_PROFILES, serves: () => true } },
  ],
  ['a provider more', { providers: [FIRST, SECOND] }],
  ['another provider', { providers: [SECOND] }],
  ['the family', { view: viewWith({ setKind: 'compact' }) }],
  ['the ceiling', { view: viewWith({ ceiling: true }) }],
  ['the session keys', { view: viewWith({ sessionKeys: 1 }) }],
  ['the nesting depth', { view: viewWith({ nestingDepth: 0 }) }],
  ['the system kind', { view: viewWith({ systemKind: 'cloud' }) }],
  ['whether code runs', { view: viewWith({ codeRuns: false }) }],
  [
    'a model tool more',
    withTools(
      [toolOf('A'), toolOf('B'), toolOf('E')],
      [toolOf('C'), toolOf('D')],
    ),
  ],
  [
    'a model tool of another name in the same words',
    withTools(
      [toolOf('A'), toolOf('E', undefined, 'B reads')],
      [toolOf('C'), toolOf('D')],
    ),
  ],
  [
    'a model tool in other words',
    withTools(
      [toolOf('A'), toolOf('B', undefined, 'B writes')],
      [toolOf('C'), toolOf('D')],
    ),
  ],
  [
    'a script tool in other words',
    withTools(
      [toolOf('A'), toolOf('B')],
      [toolOf('C'), toolOf('D', undefined, 'D writes')],
    ),
  ],
];

describe('a start takes the first selection only where every fact is equal', () => {
  it('takes it for an equal start built anew', () => {
    const { guides } = new StartSelections();
    const first = guides.take(factsWith(), () => undefined);
    const again = guides.take(factsWith(), () =>
      assert.fail('an equal start selects nothing'),
    );
    assert.equal(again, first);
  });

  for (const [what, facts] of ONE_FACT) {
    it(`selects again where one differs: ${what}`, () => {
      const { guides } = new StartSelections();
      guides.take(factsWith(), () => undefined);
      let selected = 0;
      guides.take(factsWith(facts), () => {
        selected += 1;
        return undefined;
      });
      assert.equal(selected, 1);
    });
  }

  it('answers another registry its own values of a tool of the same name and words', () => {
    const { prompts } = new StartSelections();
    const taken = (
      registry: object,
      values: readonly [string, ...string[]],
    ): readonly string[] => {
      const view = viewWith({
        registered: { model: [toolOf('A', values)], script: [] },
      });
      return prompts
        .take(factsWith({ registry, view }), () =>
          [...view.modelTools.values()].map((tool) => ({
            name: tool.name,
            description: toolFields(tool).values('object_type').join(', '),
            argsSchema: {},
            instruction: () => ({ headline: '', steps: [], notes: [] }),
          })),
        )
        .map((prompt) => prompt.description);
    };
    assert.deepEqual(taken(REGISTRY, ['CLASS', 'PROGRAM']), ['CLASS, PROGRAM']);
    assert.deepEqual(taken({}, ['PROGRAM']), ['PROGRAM']);
  });
});

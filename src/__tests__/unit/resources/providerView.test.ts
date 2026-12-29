/**
 * The view a provider is asked with (spec §1), as a server instance builds
 * it once its tools are registered, on the core, compact and tiny sets
 * lib's tool-set exports build: each caller's effective tools after every
 * skip of the registration and the access decision, `may` restricted to
 * them, the ceiling, and the host's script-run bounds.
 *
 * Runs in the unit suite: a real `McpServer` over the SDK's in-memory
 * transport; nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { compactModifyEntries } from '@mcp-abap-adt/compact-modify';
import {
  compactDataEntries,
  compactReadOnlyEntries,
} from '@mcp-abap-adt/compact-readonly-entries';
import * as z from 'zod';
import {
  matchesQuery,
  offersValue,
  PROVIDER_KINDS,
  providerViewOf,
  RESOURCE_KINDS,
  toolFields,
  uriRunnable,
} from '../../../index';
import {
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { HandlerExporter } from '../../../lib/handlers/HandlerExporter';
import type { IHandlersRegistry } from '../../../lib/handlers/interfaces';
import type { CompositeHandlersRegistry } from '../../../lib/handlers/registry/CompositeHandlersRegistry';
import type { ProviderView } from '../../../lib/resources/providerView';
import { scriptEligible } from '../../../lib/scriptRuns/eligibility';
import {
  compactToolSetOf,
  familyOf,
  fullToolSet,
  setProviderView,
  type ToolSet,
} from '../../../lib/toolSet';
import { registryOf, tinyToolSet } from '../../helpers/tinySets';
import { clientOf } from '../backgroundRuns/harness';
import { sapConnection, stand } from '../scriptRuns/runHarness';
import {
  fakeProvider,
  GUIDE_INDEX_TEXT,
  GUIDE_INDEX_URI,
  ProviderServer,
} from './providerStand';

afterEach(() => {
  mock.restoreAll();
  resetProcessLatchForTests();
});

const compactSet = compactToolSetOf({
  readOnly: compactReadOnlyEntries,
  data: compactDataEntries,
  modify: compactModifyEntries,
});

interface Served {
  readonly denied?: readonly string[];
  readonly scriptOnly?: readonly string[];
  /** Absent: no owner of script runs. */
  readonly owner?: { readonly parallelCalls?: number } | undefined;
  /** Whether it keeps batches and read envelopes; absent, not. */
  readonly batches?: true;
  /** The system type the server states; absent, `onprem`. */
  readonly systemType?: 'onprem' | 'cloud' | 'legacy' | 'none';
  /** `--allow-workaround`; absent, off. */
  readonly allowWorkaround?: true;
}

function registryFor(set: ToolSet, served: Served): CompositeHandlersRegistry {
  return registryOf(
    set,
    'stdio',
    { dataTools: false },
    (served.denied ?? []).map((entry) => parseDeniedEntry(entry, 'test')),
    served.scriptOnly === undefined
      ? undefined
      : {
          scriptOnlyActions: served.scriptOnly.map((entry) =>
            parseScriptOnlyEntry(entry, 'test'),
          ),
        },
  );
}

/** The view the provider of a server serving `set` is asked with. */
async function viewOf(
  set: ToolSet,
  served: Served = {},
): Promise<ProviderView> {
  const provider = fakeProvider();
  const owner =
    served.owner === undefined
      ? undefined
      : stand(
          served.owner.parallelCalls === undefined
            ? {}
            : { parallelCalls: served.owner.parallelCalls },
        ).owner;
  const client = await clientOf(
    new ProviderServer({
      registry: registryFor(set, served),
      owner,
      providers: [provider],
      systemType: served.systemType,
      batches: served.batches,
      allowWorkaround: served.allowWorkaround,
    }),
  );
  try {
    // Compact lists its resources with HandlerResource list (2026-12-27).
    const listing = await (familyOf(set) === 'compact'
      ? client.call('HandlerResource', { action: 'list' })
      : client.call('ListResources', {}));
    assert.equal(listing.isError, false, JSON.stringify(listing.payload));
    const view = provider.views.at(-1);
    assert.ok(view !== undefined);
    return view;
  } finally {
    await client.close();
  }
}

/** The names `set`'s registry holds before any server skips one. */
function registryNames(set: ToolSet): Set<string> {
  return new Set(
    registryFor(set, {})
      .getHandlerGroups()
      .flatMap((group) => group.getHandlers())
      .map((entry) => entry.toolDefinition.name),
  );
}

describe('the provider view', () => {
  it('leaves out a tool the registration skips, from both maps', async () => {
    // No background-run strategy: the server lists no background-run tool.
    assert.ok(registryNames(fullToolSet).has('GetBackgroundRun'));
    const view = await viewOf(fullToolSet, { owner: {} });
    assert.equal(view.modelTools.has('GetBackgroundRun'), false);
    assert.equal(view.scriptTools.has('GetBackgroundRun'), false);
    assert.equal(view.setKind, 'core');
    assert.equal(view.ceiling, false);
  });

  it('leaves out of the model a tool denied', async () => {
    const view = await viewOf(fullToolSet, {
      owner: {},
      denied: ['GetClass'],
    });
    assert.equal(view.modelTools.has('GetClass'), false);
    assert.equal(view.scriptTools.has('GetClass'), false);
    assert.equal(view.may('model', 'GetClass'), false);
    assert.ok(view.modelTools.has('GetProgram'));
    assert.equal(view.may('model', 'GetProgram'), true);
  });

  it('holds a script-only tool in the script view alone', async () => {
    const view = await viewOf(fullToolSet, {
      owner: {},
      scriptOnly: ['GetClass'],
    });
    assert.equal(view.modelTools.has('GetClass'), false);
    assert.ok(view.scriptTools.has('GetClass'));
    assert.equal(view.may('model', 'GetClass'), false);
    assert.equal(view.may('script', 'GetClass'), true);
    // With its schema.
    const schema = view.scriptTools.get('GetClass')?.inputSchema;
    assert.equal(typeof schema, 'object');
  });

  it('gives a script its own words for HandlerBatch: the session key, not a state handle', async () => {
    const view = await viewOf(compactSet, { owner: {} });
    const words = (tools: ProviderView['modelTools']) =>
      tools.get('HandlerBatch')?.description ?? '';
    assert.ok(words(view.modelTools).includes('state_handle'));
    assert.equal(words(view.scriptTools).includes('state_handle'), false);
    assert.ok(words(view.scriptTools).includes('{ session: n }'));
    // Any other tool reads the same to both.
    assert.equal(
      view.scriptTools.get('HandlerRead')?.description,
      view.modelTools.get('HandlerRead')?.description,
    );
  });

  it('leaves out of the script view a tool no script may call', async () => {
    const view = await viewOf(fullToolSet, { owner: {} });
    const ineligible = registryFor(fullToolSet, {})
      .getHandlerGroups()
      .flatMap((group) => group.getHandlers())
      .filter((entry) => !scriptEligible(entry))
      .map((entry) => entry.toolDefinition.name)
      .filter((name) => view.modelTools.has(name));
    assert.ok(ineligible.length > 0, 'the model sees a script-ineligible tool');
    for (const name of ineligible) {
      assert.equal(view.scriptTools.has(name), false, name);
      assert.equal(view.may('script', name), false, name);
    }
  });

  it('offers recording in a view exactly where that view’s caller can open and send: the script’s by what scripts call, the model’s by its own list', async () => {
    const pair = ['CreateReadEnvelope', 'ExecuteReadEnvelope'];
    const actions = ['HandlerBatch.begin', 'HandlerBatch.end'];
    const core = (tools: ProviderView['modelTools']): boolean => {
      const read = tools.get('GetClass');
      assert.ok(read);
      const taken = toolFields(read).has('envelope_handle');
      assert.equal(read.description.includes('envelope_handle'), taken);
      return taken;
    };
    // Compact says nothing of recording in a read: HandlerBatch states the
    // rule once, so no view's HandlerRead describes it, whatever is callable.
    const compact = (tools: ProviderView['modelTools']): boolean =>
      tools.get('HandlerRead')?.description?.includes('ecordable') === true;
    for (const [set, offers, needed, describes] of [
      [fullToolSet, core, pair, true],
      [compactSet, compact, actions, false],
    ] as const) {
      const offered = async (served: Served) => {
        const view = await viewOf(set, {
          owner: {},
          batches: true,
          ...served,
        });
        return {
          model: offers(view.modelTools),
          script: offers(view.scriptTools),
          called: needed.every((each) => {
            const [tool = '', value] = each.split('.');
            return view.may('script', tool, value);
          }),
        };
      };
      assert.deepEqual(await offered({}), {
        model: describes,
        script: describes,
        called: true,
      });
      for (const one of needed) {
        assert.deepEqual(
          await offered({ denied: [one] }),
          { model: false, script: false, called: false },
          `${one} denied`,
        );
        assert.deepEqual(
          await offered({ scriptOnly: [one] }),
          { model: false, script: describes, called: true },
          `${one} for scripts alone`,
        );
      }
    }
  });

  it('answers per value on compact: a type denied, another allowed', async () => {
    const view = await viewOf(compactSet, {
      owner: {},
      denied: ['HandlerRead.CLASS'],
    });
    assert.equal(view.setKind, 'compact');
    assert.ok(view.modelTools.has('HandlerRead'));
    assert.equal(view.may('model', 'HandlerRead', 'CLASS'), false);
    assert.equal(view.may('model', 'HandlerRead', 'PROGRAM'), true);
  });

  it('on tiny: the ceiling holds, and scripts reach the core set', async () => {
    const tiny = await viewOf(tinyToolSet, { owner: {} });
    const core = await viewOf(fullToolSet, { owner: {} });
    assert.equal(tiny.ceiling, true);
    assert.equal(tiny.setKind, 'core');
    assert.equal(tiny.modelTools.has('GetClass'), false);
    assert.ok(tiny.modelTools.has('RunScript'));
    assert.deepEqual([...tiny.scriptTools.keys()].sort(), [
      ...[...core.scriptTools.keys()].sort(),
    ]);
  });

  it('states the session keys and the nesting depth only where script runs are served', async () => {
    const served = await viewOf(fullToolSet, { owner: { parallelCalls: 5 } });
    assert.equal(served.sessionKeys, 5);
    assert.equal(served.nestingDepth, 3);
    const none = await viewOf(fullToolSet);
    assert.equal(none.sessionKeys, undefined);
    assert.equal(none.nestingDepth, undefined);
    assert.equal(none.modelTools.has('RunScript'), false);
  });

  it('carries the listed description, schema and search texts of a tool', async () => {
    const view = await viewOf(fullToolSet, { owner: {} });
    const tool = view.modelTools.get('GetClass');
    assert.ok(tool !== undefined);
    assert.ok(tool.description.length > 0);
    const schema = tool.inputSchema;
    assert.ok(typeof schema === 'object' && schema !== null);
    assert.equal(Reflect.get(schema, 'type'), 'object');
    assert.ok(tool.search !== undefined);
    assert.ok(tool.search.keywords.length > 0);
  });

  it("is built from the access decision a registry carries: registryOf's and an exporter's", () => {
    const denied = [parseDeniedEntry('GetClass', 'test')];
    const core = registryOf(fullToolSet, 'stdio', { dataTools: false }, denied);
    assert.equal(core.accessMay()?.('model', 'GetClass'), false);
    assert.equal(core.accessMay()?.('model', 'GetProgram'), true);
    assert.equal(core.hasModelCeiling(), false);
    assert.equal(
      registryOf(tinyToolSet, 'stdio', { dataTools: false }).hasModelCeiling(),
      true,
    );
    const exported = new HandlerExporter({
      systemType: 'onprem',
      deniedActions: denied,
    }).createRegistry();
    assert.equal(exported.accessMay()?.('model', 'GetClass'), false);
    assert.equal(exported.accessMay()?.('model', 'GetProgram'), true);
    assert.equal(exported.hasModelCeiling(), false);
  });

  it("is exported from the lib entry, and restricts may to each caller's map", () => {
    assert.deepEqual(PROVIDER_KINDS, [...RESOURCE_KINDS, 'catalog']);
    assert.equal(matchesQuery({ uri: 'a' }, undefined), true);
    const tool = { name: 'RunScript', description: 'runs', inputSchema: {} };
    const view = providerViewOf({
      setKind: 'core',
      registered: { model: [tool], script: [] },
      may: () => true,
      ceiling: false,
      sessionKeys: undefined,
      nestingDepth: undefined,
      systemKind: undefined,
      codeRuns: true,
    });
    assert.equal(view.may('model', 'RunScript'), true);
    assert.equal(view.may('script', 'RunScript'), false);
    assert.equal(view.may('model', 'GetClass'), false);
    assert.equal(uriRunnable(view, 'model'), false);
  });

  it('states the system kind of its input, and none where none is given', async () => {
    const input = {
      setKind: 'core',
      registered: { model: [], script: [] },
      may: () => true,
      ceiling: false,
      sessionKeys: undefined,
      nestingDepth: undefined,
      codeRuns: true,
    } as const;
    assert.equal(
      providerViewOf({ ...input, systemKind: 'onprem' }).systemKind,
      'onprem',
    );
    assert.equal(
      providerViewOf({ ...input, systemKind: 'cloud' }).systemKind,
      'cloud',
    );
    assert.equal(
      providerViewOf({ ...input, systemKind: undefined }).systemKind,
      undefined,
    );
    // A server instance: the kind it states, none where it states none.
    assert.equal((await viewOf(fullToolSet)).systemKind, 'onprem');
    assert.equal(
      (await viewOf(fullToolSet, { systemType: 'cloud' })).systemKind,
      'cloud',
    );
    assert.equal(
      (await viewOf(fullToolSet, { systemType: 'none' })).systemKind,
      undefined,
    );
    // legacy is an on-premise system (owner, 2026-12-15).
    assert.equal(
      (await viewOf(fullToolSet, { systemType: 'legacy' })).systemKind,
      'onprem',
    );
  });

  it('states whether code runs: not on legacy, on every other kind and with none stated (owner, 2026-12-15)', async () => {
    for (const [systemType, runs] of [
      ['onprem', true],
      ['cloud', true],
      ['none', true],
      ['legacy', false],
    ] as const) {
      assert.equal(
        (await viewOf(fullToolSet, { systemType })).codeRuns,
        runs,
        systemType,
      );
    }
  });

  it('states what a script run may create: a class in $TMP under ZCL_TMP_ where temporary objects are allowed, never on ABAP Cloud, and why none', async () => {
    // Why none is allowed: no --allow-workaround, or ABAP Cloud whatever the permission.
    const none = {
      allowed: false,
      package: '',
      prefix: '',
      refused: 'no-permission',
    };
    const cloud = {
      allowed: false,
      package: '',
      prefix: '',
      refused: 'abap-cloud',
    };
    const allowed = { allowed: true, package: '$TMP', prefix: 'ZCL_TMP_' };
    assert.deepEqual((await viewOf(fullToolSet, {})).temporaryObjects, none);
    for (const [systemType, status] of [
      ['onprem', allowed],
      ['cloud', cloud],
    ] as const) {
      assert.deepEqual(
        (
          await viewOf(fullToolSet, {
            systemType,
            allowWorkaround: true,
          })
        ).temporaryObjects,
        status,
        systemType,
      );
    }
    for (const [allowWorkaround, status] of [
      [true, allowed],
      [false, none],
    ] as const) {
      const provider = fakeProvider();
      const entries = new HandlerExporter({
        systemType: 'onprem',
        allowWorkaround,
        resourceProviders: [provider],
      }).getHandlerEntries();
      const list = entries.find(
        (entry) => entry.toolDefinition.name === 'ListResources',
      );
      assert.ok(list !== undefined);
      await list.call(
        { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
        {},
      );
      assert.deepEqual(provider.views.at(-1)?.temporaryObjects, status);
    }
    // A launcher's view of a set, before any server is built.
    for (const [systemType, status] of [
      ['onprem', allowed],
      ['cloud', cloud],
    ] as const) {
      const host = {
        resourceTools: true,
        scriptRuns: true,
        sessionKeys: 16,
        nestingDepth: 1,
        systemType,
      };
      assert.deepEqual(
        setProviderView(
          fullToolSet,
          'stdio',
          { dataTools: false, temporaryObjects: true },
          host,
        ).temporaryObjects,
        status,
        systemType,
      );
    }
  });

  it("an exporter's view states the exporter's kind", async () => {
    for (const [systemType, kind] of [
      ['onprem', 'onprem'],
      ['cloud', 'cloud'],
      ['legacy', 'onprem'],
      [undefined, undefined],
    ] as const) {
      const provider = fakeProvider();
      const entries = new HandlerExporter({
        ...(systemType === undefined ? {} : { systemType }),
        resourceProviders: [provider],
      }).getHandlerEntries();
      const list = entries.find(
        (entry) => entry.toolDefinition.name === 'ListResources',
      );
      assert.ok(list !== undefined);
      await list.call(
        { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
        {},
      );
      assert.equal(provider.views.at(-1)?.systemKind, kind, systemType);
    }
  });

  it('offersValue: a dispatch value the registered schema offers, none once denied', async () => {
    const full = await viewOf(compactSet, { owner: {} });
    const write = full.modelTools.get('HandlerWrite');
    assert.ok(write !== undefined);
    assert.equal(offersValue(write, 'CLASS'), true);
    assert.equal(offersValue(write, 'create'), true);
    assert.equal(offersValue(write, 'NOT_A_TYPE'), false);
    // A type denied for every action is cut.
    const denied = await viewOf(compactSet, {
      owner: {},
      denied: ['HandlerWrite.CLASS'],
    });
    const cut = denied.modelTools.get('HandlerWrite');
    assert.ok(cut !== undefined);
    assert.equal(offersValue(cut, 'CLASS'), false);
    assert.equal(offersValue(cut, 'PROGRAM'), true);
    // An action field, and a one-value enum written as `const`.
    const system = full.modelTools.get('HandlerSearch');
    assert.ok(system !== undefined);
    assert.equal(offersValue(system, 'where_used'), true);
    assert.equal(
      offersValue(
        {
          name: 'T',
          description: '',
          inputSchema: { properties: { action: { const: 'only' } } },
        },
        'only',
      ),
      true,
    );
  });

  it('reports the declared family: a compact server with its Handler tools denied is still compact', async () => {
    // Every Handler tool but HandlerResource, which the view is read through.
    const handlers = [...registryNames(compactSet)].filter(
      (name) => name.startsWith('Handler') && name !== 'HandlerResource',
    );
    assert.ok(handlers.length > 0);
    const view = await viewOf(compactSet, { owner: {}, denied: handlers });
    assert.deepEqual(
      [...view.modelTools.keys()].filter((name) => name.startsWith('Handler')),
      ['HandlerResource'],
    );
    assert.equal(view.setKind, 'compact');
  });

  it('states no run bounds where no start tool is served, though an owner is given', async () => {
    const view = await viewOf(fullToolSet, {
      owner: { parallelCalls: 5 },
      denied: ['RunScript', 'RunScripts'],
    });
    assert.equal(view.modelTools.has('RunScript'), false);
    assert.equal(view.scriptTools.has('RunScript'), false);
    assert.equal(view.sessionKeys, undefined);
    assert.equal(view.nestingDepth, undefined);
  });

  it("on an exporter's handed-out entries: the variant's schema the call is checked against", async () => {
    const provider = fakeProvider();
    const entries = new HandlerExporter({
      systemType: 'cloud',
      resourceProviders: [provider],
    }).getHandlerEntries();
    const list = entries.find(
      (entry) => entry.toolDefinition.name === 'ListResources',
    );
    assert.ok(list !== undefined);
    await list.call(
      { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
      {},
    );
    const view = provider.views.at(-1);
    assert.ok(view !== undefined);
    const schema = view.modelTools.get('GetObjectDraft')?.inputSchema;
    const properties = Reflect.get(Object(schema), 'properties');
    const types = Reflect.get(
      Object(Reflect.get(Object(properties), 'object_type')),
      'enum',
    );
    assert.ok(Array.isArray(types), JSON.stringify(schema));
    assert.ok(types.includes('CLASS'), JSON.stringify(types));
    assert.equal(types.includes('PROGRAM'), false);
    assert.equal(types.includes('INCLUDE'), false);
  });

  it('states no run bounds on an exporter whose start tools are denied', async () => {
    const provider = fakeProvider();
    const entries = new HandlerExporter({
      systemType: 'onprem',
      deniedActions: [
        parseDeniedEntry('RunScript', 'test'),
        parseDeniedEntry('RunScripts', 'test'),
      ],
      scriptRuns: {
        owner: stand({ parallelCalls: 5 }).owner,
        tools: { admit: () => ({ allowed: true }) },
      },
      resourceProviders: [provider],
    }).getHandlerEntries();
    const list = entries.find(
      (entry) => entry.toolDefinition.name === 'ListResources',
    );
    assert.ok(list !== undefined);
    await list.call(
      { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
      {},
    );
    const view = provider.views.at(-1);
    assert.ok(view !== undefined);
    assert.equal(view.sessionKeys, undefined);
    assert.equal(view.nestingDepth, undefined);
  });

  it("serves the providers beside an embedder's own registry, its tools in the model's map", async () => {
    const provider = fakeProvider();
    const registry: IHandlersRegistry = {
      registerAllTools(server) {
        server.registerTool(
          'MyTool',
          {
            description: 'An embedder tool',
            inputSchema: { order: z.string().describe('An order') },
          },
          async () => ({ content: [{ type: 'text', text: 'mine' }] }),
        );
      },
      registerTool() {},
      getRegisteredTools: () => ['MyTool'],
    };
    const client = await clientOf(
      new ProviderServer({ registry, providers: [provider] }),
    );
    try {
      const names = (await client.list()).tools.map((tool) => tool.name);
      assert.ok(names.includes('MyTool'));
      assert.ok(names.includes('ListResources'));
      assert.ok(names.includes('ReadResource'));
      const read = await client.call('ReadResource', { uri: GUIDE_INDEX_URI });
      assert.equal(read.payload.text, GUIDE_INDEX_TEXT);
      const view = provider.views.at(-1);
      assert.ok(view !== undefined);
      const mine = view.modelTools.get('MyTool');
      assert.ok(mine !== undefined);
      assert.equal(mine.description, 'An embedder tool');
      const properties = Reflect.get(Object(mine.inputSchema), 'properties');
      assert.ok(Object.hasOwn(Object(properties), 'order'));
      assert.ok(view.modelTools.has('ListResources'));
      assert.equal(view.setKind, 'core');
    } finally {
      await client.close();
    }
  });
});

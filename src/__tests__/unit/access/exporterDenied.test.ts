/**
 * `HandlerExporter` takes the denied actions (spec §3.1): a denied tool is
 * in none of its paths — `getHandlerEntries()`, `getToolNames()`,
 * `registerOnServer()` — and every other exported definition is unchanged;
 * a `Tool.value` entry on a full-set tool matches nothing.
 *
 * Script-only tools (script-only spec §6): every path hands out and
 * registers the model view, a run started there calls on the script view,
 * and RunScript's scope reads the script view. Runs in the unit suite on
 * fake runner children (`runHarness.ts`); nothing leaves the process.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js';
import * as z from 'zod';
import {
  parseAllowedEntry,
  parseDeniedEntry,
  parseScriptOnlyEntry,
} from '../../../lib/access/deniedActions';
import { SCRIPT_MODEL_CEILING } from '../../../lib/access/toolAccess';
import { resetProcessLatchForTests } from '../../../lib/activeTools';
import { noopLogger } from '../../../lib/handlerLogger';
import { BaseHandlerGroup } from '../../../lib/handlers/base/BaseHandlerGroup';
import {
  HandlerExporter,
  type HandlerExporterOptions,
} from '../../../lib/handlers/HandlerExporter';
import {
  defineTool,
  type HandlerEntry,
  type IHandlerGroup,
} from '../../../lib/handlers/interfaces';
import { noConnectionContext } from '../../../lib/handlers/registry/expositionRegistry';
import type { ExporterRunInput } from '../../../lib/scriptRuns/exporterContext';
import * as exporterContextModule from '../../../lib/scriptRuns/exporterContext';
import { isScriptRunTool } from '../../../lib/scriptRuns/tools';
import { readOnlyToolNames } from '../../../lib/toolSet';
import { listedJson } from '../../helpers/listedJson';
import { parityConnection } from '../../helpers/lowToCompact';
import { McpSession } from '../../integration/helpers/testers/hardMode';
import {
  answerInRun,
  type Stand,
  sapConnection,
  stand,
} from '../scriptRuns/runHarness';

const DENIED = [
  parseDeniedEntry('GetPackage', 'test'),
  parseDeniedEntry('GetClass.CLASS', 'test'),
];

/** The tool names a client lists from a server the exporter registered on. */
async function listedNames(exporter: HandlerExporter): Promise<string[]> {
  const server = new McpServer({ name: 'exporter', version: '1' });
  exporter.registerOnServer(server, () => parityConnection());
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'exporter-client', version: '1' });
  await client.connect(clientSide);
  try {
    return (await client.listTools()).tools.map((tool) => tool.name);
  } finally {
    await client.close();
    await server.close();
  }
}

describe('HandlerExporter with deniedActions', () => {
  const denied = new HandlerExporter({ deniedActions: DENIED });
  const plain = new HandlerExporter();

  it('leaves the denied tool out of every path', async () => {
    assert.equal(
      denied
        .getHandlerEntries()
        .some((entry) => entry.toolDefinition.name === 'GetPackage'),
      false,
    );
    assert.equal(denied.getToolNames().includes('GetPackage'), false);
    assert.ok(plain.getToolNames().includes('GetPackage'));
    const listed = await listedNames(denied);
    assert.equal(listed.includes('GetPackage'), false);
    assert.ok(listed.includes('GetClass'));
  });

  it('hands out every other definition unchanged', () => {
    const stated = (exporter: HandlerExporter) =>
      Object.fromEntries(
        exporter.getHandlerEntries().map((entry) => [
          entry.toolDefinition.name,
          {
            description: entry.toolDefinition.description,
            inputSchema: listedJson(entry.toolDefinition.inputSchema),
          },
        ]),
      );
    const { GetPackage: _left, ...others } = stated(plain);
    assert.deepEqual(stated(denied), others);
  });
});

/**
 * Script-only tools on the exporter (script-only spec §6): every path hands
 * out and registers the model view, a run started there calls on the script
 * view, and RunScript's scope is read from the script view.
 */
/**
 * A group named `extra` of plain tools, one per name of `tools` (`Extra` by
 * default), stating onprem as the exporters here do.
 */
class ExtraGroup extends BaseHandlerGroup {
  protected groupName = 'extra';
  private readonly tools: readonly string[];
  constructor(...tools: string[]) {
    super({ ...noConnectionContext(), systemType: 'onprem' });
    this.tools = tools.length > 0 ? tools : ['Extra'];
  }
  getHandlers(): HandlerEntry[] {
    return this.tools.map((name) =>
      defineTool(
        { name, description: name, inputSchema: z.object({}) },
        async () => ({ content: [{ type: 'text' as const, text: name }] }),
      ),
    );
  }
}

describe('HandlerExporter with scriptOnlyActions', () => {
  afterEach(() => {
    resetProcessLatchForTests();
  });

  const exporterOf = (
    s: Stand,
    options: Omit<HandlerExporterOptions, 'scriptRuns'> = {},
  ) =>
    new HandlerExporter({
      systemType: 'onprem',
      ...options,
      scriptRuns: {
        owner: s.owner,
        tools: { admit: () => ({ allowed: true }) },
        freshConnection: async () => sapConnection('run', 'RUN_USER'),
      },
    });

  const SCRIPT_ONLY_GETCLASS = {
    scriptOnlyActions: [parseScriptOnlyEntry('GetClass', 'test')],
  };
  const CLASS = { class_name: 'ZC' };
  const names = (entries: readonly HandlerEntry[]) =>
    entries.map((entry) => entry.toolDefinition.name);

  /** Calls `name` of `entries` as an embedder calls a handed-out entry. */
  const callOf =
    (entries: readonly HandlerEntry[]) =>
    (name: string, args: Record<string, unknown>) => {
      const entry = entries.find((each) => each.toolDefinition.name === name);
      assert.ok(entry !== undefined, `${name} is handed out`);
      return entry.call(
        { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
        args as never,
      );
    };

  /** A server the exporter registered on, a session on it. */
  const registered = async (exporter: HandlerExporter) => {
    const server = new McpServer({ name: 'exporter', version: '1' });
    exporter.registerOnServer(server, () => sapConnection('from', 'RUN_USER'));
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const session = new McpSession(clientSide);
    await server.connect(serverSide);
    await session.initialize();
    const tools = async () =>
      ListToolsResultSchema.parse(await session.request('tools/list', {}))
        .tools;
    return {
      session,
      tools,
      close: async () => {
        await session.close();
        await server.close();
      },
    };
  };

  it('getHandlerEntries hands out the model view', async () => {
    const s = stand();
    const entries = exporterOf(s, SCRIPT_ONLY_GETCLASS).getHandlerEntries();
    assert.equal(names(entries).includes('GetClass'), false);
    assert.ok(names(entries).includes('RunScript'));
    const answer = JSON.stringify(
      await answerInRun(
        () => callOf(entries)('RunScript', { script: 'return 1', wait: false }),
        s.runner,
        'GetClass',
        CLASS,
      ),
    );
    assert.ok(answer.includes('\\"success\\":true'), answer);
  });

  it('registerOnServer lists the model view', async () => {
    const s = stand();
    const server = await registered(exporterOf(s, SCRIPT_ONLY_GETCLASS));
    try {
      const listed = (await server.tools()).map((tool) => tool.name);
      assert.equal(listed.includes('GetClass'), false);
      assert.ok(listed.includes('RunScript'));
      const answer = JSON.stringify(
        await answerInRun(
          () =>
            server.session.request('tools/call', {
              name: 'RunScript',
              arguments: { script: 'return 1', wait: false },
            }),
          s.runner,
          'GetClass',
          CLASS,
        ),
      );
      assert.ok(answer.includes('\\"success\\":true'), answer);
    } finally {
      await server.close();
    }
  });

  it('createRegistry carries both views', () => {
    const registry = exporterOf(stand(), SCRIPT_ONLY_GETCLASS).createRegistry();
    const namesIn = (groups: readonly IHandlerGroup[] | undefined) =>
      (groups ?? []).flatMap((group) => names(group.getHandlers()));
    assert.equal(
      namesIn(registry.getHandlerGroups()).includes('GetClass'),
      false,
    );
    assert.ok(namesIn(registry.getScriptHandlerGroups()).includes('GetClass'));
    // Nothing configured, nothing changes: no script view, one map.
    const plain = exporterOf(stand()).createRegistry();
    assert.equal(plain.getScriptHandlerGroups(), undefined);
    assert.equal(plain.filterImplicitScriptGroups, undefined);
  });

  it("createRegistry's add takes the exporter's policy in each view, and remove reaches both", () => {
    const registry = exporterOf(stand(), {
      deniedActions: [parseDeniedEntry('ExtraDenied', 'test')],
      scriptOnlyActions: [
        parseScriptOnlyEntry('GetClass', 'test'),
        parseScriptOnlyEntry('ExtraScript', 'test'),
      ],
    }).createRegistry();
    const extras = (groups: readonly IHandlerGroup[] | undefined) =>
      (groups ?? [])
        .flatMap((group) => names(group.getHandlers()))
        .filter((name) => name.startsWith('Extra'));
    const plainExtras = () =>
      registry
        .plainListing()
        .tools.map((tool) => tool.definition.name)
        .filter((name) => name.startsWith('Extra'));
    registry.addHandlerGroup(
      new ExtraGroup('Extra', 'ExtraScript', 'ExtraDenied'),
    );
    // The served groups and the plain ones: the model's view.
    assert.deepEqual(extras(registry.getHandlerGroups()), ['Extra']);
    assert.deepEqual(plainExtras(), ['Extra']);
    assert.deepEqual(extras(registry.getScriptHandlerGroups()), [
      'Extra',
      'ExtraScript',
    ]);
    registry.removeHandlerGroup('extra');
    assert.deepEqual(extras(registry.getHandlerGroups()), []);
    assert.deepEqual(plainExtras(), []);
    assert.deepEqual(extras(registry.getScriptHandlerGroups()), []);
  });

  it("createRegistry's add under a model ceiling: the model keeps only the ceiling's tools", () => {
    const registry = exporterOf(stand(), {
      modelCeiling: SCRIPT_MODEL_CEILING,
    }).createRegistry();
    const extras = (groups: readonly IHandlerGroup[] | undefined) =>
      (groups ?? [])
        .flatMap((group) => names(group.getHandlers()))
        .filter((name) => name.startsWith('Extra'));
    registry.addHandlerGroup(new ExtraGroup());
    assert.deepEqual(extras(registry.getHandlerGroups()), []);
    assert.deepEqual(extras(registry.getScriptHandlerGroups()), ['Extra']);
  });

  it("one createRegistry's add and remove reach no other registry and none of the exporter's paths", async () => {
    for (const options of [{}, SCRIPT_ONLY_GETCLASS]) {
      const exporter = exporterOf(stand(), options);
      const first = exporter.createRegistry();
      first.addHandlerGroup(new ExtraGroup());
      const carriesExtra = (listed: readonly string[]) =>
        listed.includes('Extra');
      assert.ok(
        carriesExtra(
          first.plainListing().tools.map((tool) => tool.definition.name),
        ),
      );
      const second = exporter.createRegistry();
      assert.equal(
        carriesExtra(
          second.plainListing().tools.map((tool) => tool.definition.name),
        ),
        false,
      );
      assert.equal(carriesExtra(names(exporter.getHandlerEntries())), false);
      assert.equal(carriesExtra(await listedNames(exporter)), false);
      first.removeHandlerGroup('extra');
      assert.equal(carriesExtra(names(exporter.getHandlerEntries())), false);
    }
  });

  it("RunScript's scope reads the script view", async () => {
    // deny: * with every read tool allowed, every write tool script-only:
    // the model sees reads alone, a script may call the writes.
    const plain = exporterOf(stand()).getHandlerEntries();
    const readOnly = readOnlyToolNames();
    const library = names(plain).filter((name) => !isScriptRunTool(name));
    const writes = library.filter((name) => !readOnly.has(name));
    const reads = library.filter((name) => readOnly.has(name));
    assert.ok(writes.length > 0 && reads.length > 0);
    const options = {
      deniedActions: [parseDeniedEntry('*', 'test')],
      allowedActions: reads.map((name) => parseAllowedEntry(name, 'test')),
      scriptOnlyActions: writes.map((name) =>
        parseScriptOnlyEntry(name, 'test'),
      ),
    };
    const fullScope = (description: string | undefined) =>
      assert.equal(description?.startsWith('[read-only] '), false);
    const exporter = exporterOf(stand(), options);
    const handed = exporter.getHandlerEntries();
    for (const name of writes)
      assert.equal(names(handed).includes(name), false);
    fullScope(
      handed.find((entry) => entry.toolDefinition.name === 'RunScript')
        ?.toolDefinition.description,
    );
    const server = await registered(exporter);
    try {
      fullScope(
        (await server.tools()).find((tool) => tool.name === 'RunScript')
          ?.description,
      );
    } finally {
      await server.close();
    }
    fullScope(
      exporter
        .createRegistry()
        .getHandlerGroups()
        .flatMap((group) => group.getHandlers())
        .find((entry) => entry.toolDefinition.name === 'RunScript')
        ?.toolDefinition.description,
    );
  });

  it('the ceiling on the exporter', async () => {
    const exporter = exporterOf(stand(), {
      modelCeiling: SCRIPT_MODEL_CEILING,
    });
    const handed = names(exporter.getHandlerEntries());
    assert.ok(handed.includes('RunScript'));
    for (const name of handed) {
      assert.ok(SCRIPT_MODEL_CEILING.has(name), name);
    }
    const plain = await runMapOf(exporterOf(stand()));
    const ceiled = await runMapOf(exporter);
    assert.ok(ceiled.includes('GetClass'));
    assert.deepEqual(ceiled, plain);
  });
});

/**
 * The names of the map a real exporter hands a run's context, taken where it
 * hands it (`exporterRunContext`); the builder throws, so no run starts.
 */
async function runMapOf(exporter: HandlerExporter): Promise<string[]> {
  let entries: ExporterRunInput['entries'] | undefined;
  const taken = new Error('the entries were taken');
  const spy = mock.method(
    exporterContextModule,
    'exporterRunContext',
    (input: ExporterRunInput) => {
      entries = input.entries;
      throw taken;
    },
  );
  try {
    const runScript = exporter
      .getHandlerEntries()
      .find((entry) => entry.toolDefinition.name === 'RunScript');
    assert.ok(runScript !== undefined);
    await assert.rejects(
      runScript.call(
        { connection: sapConnection('from', 'RUN_USER'), logger: noopLogger },
        { script: 'return 1' } as never,
      ),
      (thrown) => thrown === taken,
    );
  } finally {
    spy.mock.restore();
  }
  assert.ok(entries !== undefined);
  return [...entries.keys()].sort();
}
